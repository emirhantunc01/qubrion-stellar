use super::*;
use soroban_sdk::{
    map,
    testutils::{
        storage::Instance as _, storage::Persistent as _, Address as _, EnvTestConfig, Events,
        Ledger, MockAuth, MockAuthInvoke,
    },
    vec, IntoVal, InvokeError, Map, Symbol, Val,
};

fn test_env() -> Env {
    Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    })
}

fn authorize(
    env: &Env,
    signer: &Address,
    contract: &Address,
    fn_name: &str,
    args: Vec<Val>,
    sub_invokes: &[MockAuthInvoke<'_>],
) {
    env.mock_auths(&[MockAuth {
        address: signer,
        invoke: &MockAuthInvoke {
            contract,
            fn_name,
            args,
            sub_invokes,
        },
    }]);
}

struct Fixture {
    env: Env,
    vault: Address,
    token: Address,
    admin: Address,
    owner: Address,
    guardian: Address,
    funder: Address,
    recipient: Address,
}

impl Fixture {
    fn new(env: Env) -> Self {
        env.ledger().set_timestamp(120);
        let admin = Address::generate(&env);
        let token = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let owner = Address::generate(&env);
        let guardian = Address::generate(&env);
        let vault = env.register(
            DurVault,
            (
                owner.clone(),
                guardian.clone(),
                token.clone(),
                100i128,
                60u64,
                45u64,
                120u64,
            ),
        );
        let funder = Address::generate(&env);
        let recipient = Address::generate(&env);
        Self {
            env,
            vault,
            token,
            admin,
            owner,
            guardian,
            funder,
            recipient,
        }
    }

    fn client(&self) -> DurVaultClient<'_> {
        DurVaultClient::new(&self.env, &self.vault)
    }

    fn asset(&self) -> token::Client<'_> {
        token::Client::new(&self.env, &self.token)
    }

    fn mint(&self, to: &Address, amount: i128) {
        authorize(
            &self.env,
            &self.admin,
            &self.token,
            "mint",
            (to, amount).into_val(&self.env),
            &[],
        );
        token::StellarAssetClient::new(&self.env, &self.token).mint(to, &amount);
    }

    fn auth(&self, signer: &Address, name: &str, args: impl IntoVal<Env, Vec<Val>>) {
        authorize(
            &self.env,
            signer,
            &self.vault,
            name,
            args.into_val(&self.env),
            &[],
        );
    }

    fn auth_deposit(&self, signer: &Address, amount: i128) {
        authorize(
            &self.env,
            signer,
            &self.vault,
            "deposit",
            (&self.funder, amount).into_val(&self.env),
            &[MockAuthInvoke {
                contract: &self.token,
                fn_name: "transfer",
                args: (&self.funder, &self.vault, amount).into_val(&self.env),
                sub_invokes: &[],
            }],
        );
    }

    fn deposit(&self, amount: i128) {
        self.auth_deposit(&self.funder, amount);
        self.client().deposit(&self.funder, &amount);
    }

    fn fund(&self, amount: i128) {
        self.mint(&self.funder, amount);
        self.deposit(amount);
    }

    fn send(&self, recipient: &Address, amount: i128, mode: SendMode) -> SendOutcome {
        self.auth(&self.owner, "send", (recipient, amount, mode.clone()));
        self.client().send(recipient, &amount, &mode)
    }

    fn queue(&self, amount: i128) -> u64 {
        let SendOutcome::Queued(id) = self.send(&self.recipient, amount, SendMode::QueueOnly)
        else {
            panic!("QueueOnly must queue");
        };
        id
    }

    fn assert_balances(&self, available: i128, locked: i128, recipient: i128) {
        let state = self.client().get_vault_state();
        assert_eq!((state.available, state.locked), (available, locked));
        assert_eq!(self.asset().balance(&self.recipient), recipient);
    }

    fn assert_event(&self, name: &str, indexed: impl IntoVal<Env, Val>, data: Map<Symbol, Val>) {
        let env = &self.env;
        assert_eq!(
            env.events().all().filter_by_contract(&self.vault),
            vec![
                env,
                (
                    self.vault.clone(),
                    vec![
                        env,
                        Symbol::new(env, name).into_val(env),
                        indexed.into_val(env)
                    ],
                    data.into_val(env)
                ),
            ],
        );
    }
}

// The host wraps constructor failures during deployment. Invoke the same constructor in
// a test contract frame to check the exact error codes.
#[contract]
struct ConstructorProbe;

#[contractimpl]
impl ConstructorProbe {
    pub fn check(
        env: Env,
        owner: Address,
        guardian: Address,
        asset: Address,
        limit: i128,
        window: u64,
        delay: u64,
        rotation: u64,
    ) -> Result<(), DurError> {
        DurVault::__constructor(env, owner, guardian, asset, limit, window, delay, rotation);
        Ok(())
    }
}

#[test]
fn constructor_validates_policy_roles_and_sac() {
    let f = Fixture::new(test_env());
    let probe_address = f.env.register(ConstructorProbe, ());
    let probe = ConstructorProbeClient::new(&f.env, &probe_address);
    let state = f.client().get_vault_state();
    assert_eq!(
        (&state.owner, &state.guardian, &state.token),
        (&f.owner, &f.guardian, &f.token)
    );
    assert_eq!(
        (
            state.instant_limit,
            state.window_secs,
            state.transfer_delay,
            state.rotation_delay
        ),
        (100, 60, 45, 120)
    );
    assert_eq!(
        (
            state.available,
            state.locked,
            state.ledger_timestamp,
            state.window_id
        ),
        (0, 0, 120, 2)
    );
    assert_eq!(
        (
            state.effective_window_spent,
            state.remaining_instant_allowance
        ),
        (0, 100)
    );
    assert!(state.active_ids.is_empty());
    assert!(state.pending_guardian_change.is_none());

    for (owner, guardian) in [
        (&f.owner, &f.owner),
        (&probe_address, &f.guardian),
        (&f.owner, &probe_address),
        (&f.token, &f.guardian),
        (&f.owner, &f.token),
    ] {
        assert_eq!(
            probe.try_check(owner, guardian, &f.token, &100, &60, &45, &120),
            Err(Ok(DurError::InvalidRole))
        );
    }

    for asset in [&f.funder, &f.vault] {
        assert_eq!(
            probe.try_check(&f.owner, &f.guardian, asset, &100, &60, &45, &120),
            Err(Ok(DurError::InvalidAsset))
        );
    }
    let account = Address::from_str(
        &f.env,
        "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    );
    assert_eq!(
        probe.try_check(&f.owner, &f.guardian, &account, &100, &60, &45, &120),
        Err(Ok(DurError::InvalidAsset))
    );

    for (limit, window, delay, rotation) in [
        (-1, 60, 45, 120),
        (i64::MAX as i128 + 1, 60, 45, 120),
        (100, 0, 45, 120),
        (100, 60, 0, 120),
        (100, 60, 45, 45),
        (100, 60, 45, 44),
    ] {
        assert_eq!(
            probe.try_check(
                &f.owner,
                &f.guardian,
                &f.token,
                &limit,
                &window,
                &delay,
                &rotation
            ),
            Err(Ok(DurError::InvalidPolicy))
        );
    }
    for limit in [0, i64::MAX as i128] {
        let vault = f.env.register(
            DurVault,
            (
                f.owner.clone(),
                f.guardian.clone(),
                f.token.clone(),
                limit,
                1u64,
                1u64,
                2u64,
            ),
        );
        assert_eq!(
            DurVaultClient::new(&f.env, &vault)
                .get_vault_state()
                .instant_limit,
            limit
        );
    }
}

#[test]
fn deposit_books_only_authorized_funding() {
    let f = Fixture::new(test_env());
    let env = &f.env;
    let client = f.client();
    let cap = i64::MAX as i128;
    f.mint(&f.funder, cap + 11);
    authorize(
        env,
        &f.funder,
        &f.token,
        "transfer",
        (&f.funder, &f.vault, 10i128).into_val(env),
        &[],
    );
    f.asset()
        .transfer(&f.funder, &MuxedAddress::from(&f.vault), &10);
    f.assert_balances(0, 0, 0);

    f.auth(&f.owner, "send", (&f.recipient, 1i128, SendMode::Auto));
    assert_eq!(
        client.try_send(&f.recipient, &1, &SendMode::Auto),
        Err(Ok(DurError::InsufficientAvailable))
    );
    f.auth_deposit(&f.owner, 100);
    assert_eq!(
        client.try_deposit(&f.funder, &100),
        Err(Err(InvokeError::Abort))
    );
    f.auth(&f.funder, "deposit", (&f.funder, 100i128));
    assert_eq!(
        client.try_deposit(&f.funder, &100),
        Err(Err(InvokeError::Abort))
    );
    assert_eq!(f.asset().balance(&f.funder), cap + 1);
    assert_eq!(f.asset().balance(&f.vault), 10);
    f.assert_balances(0, 0, 0);

    f.deposit(100);
    f.assert_event(
        "deposit",
        &f.funder,
        map![env, (Symbol::new(env, "amount"), 100i128.into_val(env))],
    );
    assert_eq!(f.asset().balance(&f.funder), cap - 99);
    assert_eq!(f.asset().balance(&f.vault), 110);
    assert_eq!(f.queue(40), 1);
    f.deposit(cap - 100);
    f.assert_balances(cap - 40, 40, 0);
    f.auth_deposit(&f.funder, 1);
    assert_eq!(
        client.try_deposit(&f.funder, &1),
        Err(Ok(DurError::BalanceCapExceeded))
    );
    assert_eq!(f.asset().balance(&f.funder), 1);
    assert_eq!(f.asset().balance(&f.vault), cap + 10);
    assert_eq!(
        client.try_deposit(&f.vault, &1),
        Err(Ok(DurError::InvalidDepositor))
    );
    for amount in [0, -1, cap + 1] {
        f.auth(&f.funder, "deposit", (&f.funder, amount));
        assert_eq!(
            client.try_deposit(&f.funder, &amount),
            Err(Ok(DurError::InvalidAmount))
        );
    }
}

#[test]
fn instant_allowance_is_shared_and_resets() {
    let f = Fixture::new(test_env());
    let env = &f.env;
    let client = f.client();
    let second = Address::generate(env);
    f.fund(500);
    assert_eq!(
        f.send(&f.recipient, 60, SendMode::Auto),
        SendOutcome::Instant
    );
    f.assert_event(
        "instant_sent",
        &f.recipient,
        map![
            env,
            (Symbol::new(env, "amount"), 60i128.into_val(env)),
            (Symbol::new(env, "window_id"), 2u64.into_val(env)),
            (Symbol::new(env, "window_spent"), 60i128.into_val(env)),
        ],
    );

    env.ledger().set_timestamp(179);
    assert_eq!(f.send(&second, 41, SendMode::Auto), SendOutcome::Queued(1));
    f.assert_event(
        "transfer_queued",
        1u64,
        map![
            env,
            (Symbol::new(env, "recipient"), (&second).into_val(env)),
            (Symbol::new(env, "amount"), 41i128.into_val(env)),
            (Symbol::new(env, "created_at"), 179u64.into_val(env)),
            (Symbol::new(env, "execute_after"), 224u64.into_val(env)),
        ],
    );
    assert_eq!(f.asset().balance(&second), 0);
    assert_eq!(f.queue(1), 2);
    assert_eq!(f.send(&second, 40, SendMode::Auto), SendOutcome::Instant);
    let state = client.get_vault_state();
    assert_eq!(
        (
            state.window_id,
            state.effective_window_spent,
            state.remaining_instant_allowance
        ),
        (2, 100, 0)
    );
    assert_eq!(state.active_ids, vec![env, 1, 2]);
    assert_eq!(f.asset().balance(&second), 40);

    env.ledger().set_timestamp(180);
    let state = client.get_vault_state();
    assert_eq!(
        (
            state.window_id,
            state.effective_window_spent,
            state.remaining_instant_allowance
        ),
        (3, 0, 100)
    );
    assert_eq!(
        f.send(&f.recipient, 100, SendMode::Auto),
        SendOutcome::Instant
    );
    f.assert_balances(258, 42, 160);
    f.auth(&f.owner, "send", (&f.vault, 1i128, SendMode::Auto));
    assert_eq!(
        client.try_send(&f.vault, &1, &SendMode::Auto),
        Err(Ok(DurError::InvalidRecipient))
    );
    for amount in [0, -1, i64::MAX as i128 + 1] {
        f.auth(&f.owner, "send", (&f.recipient, amount, SendMode::Auto));
        assert_eq!(
            client.try_send(&f.recipient, &amount, &SendMode::Auto),
            Err(Ok(DurError::InvalidAmount))
        );
    }
}

#[test]
fn pending_funds_resolve_exactly_once() {
    let f = Fixture::new(test_env());
    let env = &f.env;
    let client = f.client();
    f.fund(500);
    assert_eq!((f.queue(120), f.queue(130), f.queue(140)), (1, 2, 3));
    assert_eq!(
        client.get_transfer(&3),
        TransferRecord {
            id: 3,
            recipient: f.recipient.clone(),
            amount: 140,
            created_at: 120,
            execute_after: 165,
            status: TransferStatus::Pending,
        }
    );
    f.assert_balances(110, 390, 0);

    f.auth(&f.owner, "cancel_transfer", (2u64,));
    client.cancel_transfer(&2);
    f.assert_balances(240, 260, 0);
    env.ledger().set_timestamp(164);
    f.auth(&f.owner, "execute_transfer", (3u64,));
    assert_eq!(
        client.try_execute_transfer(&3),
        Err(Ok(DurError::TransferTooEarly))
    );
    f.assert_balances(240, 260, 0);

    env.ledger().set_timestamp(165);
    f.auth(&f.guardian, "veto_transfer", (1u64,));
    client.veto_transfer(&1);
    f.assert_balances(360, 140, 0);
    f.auth(&f.owner, "execute_transfer", (3u64,));
    client.execute_transfer(&3);
    f.assert_event(
        "transfer_closed",
        3u64,
        map![
            env,
            (Symbol::new(env, "recipient"), (&f.recipient).into_val(env)),
            (Symbol::new(env, "amount"), 140i128.into_val(env)),
            (
                Symbol::new(env, "status"),
                TransferStatus::Executed.into_val(env)
            ),
        ],
    );

    for (id, status) in [
        (1u64, TransferStatus::Vetoed),
        (2, TransferStatus::Cancelled),
        (3, TransferStatus::Executed),
    ] {
        assert_eq!(client.get_transfer(&id).status, status);
        f.auth(&f.guardian, "veto_transfer", (id,));
        assert_eq!(
            client.try_veto_transfer(&id),
            Err(Ok(DurError::TransferFinalized))
        );
        f.auth(&f.owner, "cancel_transfer", (id,));
        assert_eq!(
            client.try_cancel_transfer(&id),
            Err(Ok(DurError::TransferFinalized))
        );
        f.auth(&f.owner, "execute_transfer", (id,));
        assert_eq!(
            client.try_execute_transfer(&id),
            Err(Ok(DurError::TransferFinalized))
        );
    }
    assert!(client.get_vault_state().active_ids.is_empty());
    assert_eq!(
        client.try_get_transfer(&4),
        Err(Ok(DurError::UnknownTransfer))
    );
    f.auth(&f.owner, "execute_transfer", (4u64,));
    assert_eq!(
        client.try_execute_transfer(&4),
        Err(Ok(DurError::UnknownTransfer))
    );
    f.assert_balances(360, 0, 140);
    assert_eq!(f.asset().balance(&f.vault), 360);
}

#[test]
fn role_auth_and_queue_capacity() {
    let f = Fixture::new(test_env());
    let env = &f.env;
    let client = f.client();
    f.fund(500);
    f.auth(
        &f.guardian,
        "send",
        (&f.recipient, 1i128, SendMode::QueueOnly),
    );
    assert_eq!(
        client.try_send(&f.recipient, &1, &SendMode::QueueOnly),
        Err(Err(InvokeError::Abort))
    );
    for id in 1..=16 {
        assert_eq!(f.queue(1), id);
    }
    f.auth(&f.owner, "send", (&f.recipient, 1i128, SendMode::QueueOnly));
    assert_eq!(
        client.try_send(&f.recipient, &1, &SendMode::QueueOnly),
        Err(Ok(DurError::QueueFull))
    );
    assert_eq!(
        f.send(&f.recipient, 1, SendMode::Auto),
        SendOutcome::Instant
    );
    f.assert_balances(483, 16, 1);

    env.ledger().set_timestamp(166);
    f.auth(&f.owner, "veto_transfer", (1u64,));
    assert_eq!(client.try_veto_transfer(&1), Err(Err(InvokeError::Abort)));
    f.auth(&f.guardian, "cancel_transfer", (1u64,));
    assert_eq!(client.try_cancel_transfer(&1), Err(Err(InvokeError::Abort)));
    f.auth(&f.guardian, "execute_transfer", (1u64,));
    assert_eq!(
        client.try_execute_transfer(&1),
        Err(Err(InvokeError::Abort))
    );
    assert_eq!(client.get_transfer(&1).status, TransferStatus::Pending);

    f.auth(&f.guardian, "veto_transfer", (1u64,));
    client.veto_transfer(&1);
    assert_eq!(f.queue(1), 17);
    assert_eq!(
        client.get_vault_state().active_ids,
        vec![env, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]
    );
    f.assert_balances(483, 16, 1);

    f.auth(&f.owner, "cancel_transfer", (17u64,));
    client.cancel_transfer(&17);
    env.ledger().set_timestamp(u64::MAX);
    f.auth(&f.owner, "send", (&f.recipient, 1i128, SendMode::QueueOnly));
    assert_eq!(
        client.try_send(&f.recipient, &1, &SendMode::QueueOnly),
        Err(Ok(DurError::ArithmeticOverflow))
    );
    f.assert_balances(484, 15, 1);
}

#[test]
fn rotation_preserves_pending_deadlines() {
    let f = Fixture::new(test_env());
    let env = &f.env;
    let client = f.client();
    let new_guardian = Address::generate(env);
    f.fund(300);
    let first = f.queue(60);
    let first_record = client.get_transfer(&first);
    for role in [&f.owner, &f.guardian, &f.vault, &f.token] {
        f.auth(&f.owner, "propose_guardian", (role,));
        assert_eq!(
            client.try_propose_guardian(role),
            Err(Ok(DurError::InvalidRole))
        );
    }
    f.auth(&f.guardian, "propose_guardian", (&new_guardian,));
    assert_eq!(
        client.try_propose_guardian(&new_guardian),
        Err(Err(InvokeError::Abort))
    );
    f.auth(&f.owner, "propose_guardian", (&new_guardian,));
    assert_eq!(client.propose_guardian(&new_guardian), 1);
    f.assert_event(
        "guardian_proposed",
        1u64,
        map![
            env,
            (
                Symbol::new(env, "new_guardian"),
                (&new_guardian).into_val(env)
            ),
            (Symbol::new(env, "effective_after"), 240u64.into_val(env)),
        ],
    );
    assert_eq!(
        client.get_vault_state().pending_guardian_change,
        Some(GuardianProposal {
            id: 1,
            new_guardian: new_guardian.clone(),
            effective_after: 240,
        })
    );
    f.auth(&f.owner, "propose_guardian", (&new_guardian,));
    assert_eq!(
        client.try_propose_guardian(&new_guardian),
        Err(Ok(DurError::GuardianChangePending))
    );
    f.auth(&f.owner, "cancel_guardian_change", (2u64,));
    assert_eq!(
        client.try_cancel_guardian_change(&2),
        Err(Ok(DurError::UnknownGuardianChange))
    );
    f.auth(&f.guardian, "cancel_guardian_change", (1u64,));
    assert_eq!(
        client.try_cancel_guardian_change(&1),
        Err(Err(InvokeError::Abort))
    );
    f.auth(&f.owner, "cancel_guardian_change", (1u64,));
    client.cancel_guardian_change(&1);
    f.assert_event(
        "guardian_cancelled",
        1u64,
        map![
            env,
            (
                Symbol::new(env, "new_guardian"),
                (&new_guardian).into_val(env)
            ),
        ],
    );
    assert!(client.get_vault_state().pending_guardian_change.is_none());
    f.auth(&f.owner, "apply_guardian_change", (1u64,));
    assert_eq!(
        client.try_apply_guardian_change(&1),
        Err(Ok(DurError::UnknownGuardianChange))
    );

    env.ledger().set_timestamp(130);
    f.auth(&f.owner, "propose_guardian", (&new_guardian,));
    assert_eq!(client.propose_guardian(&new_guardian), 2);
    env.ledger().set_timestamp(245);
    let second = f.queue(70);
    let second_record = client.get_transfer(&second);
    assert_eq!(second_record.execute_after, 290);
    env.ledger().set_timestamp(249);
    f.auth(&f.owner, "apply_guardian_change", (2u64,));
    assert_eq!(
        client.try_apply_guardian_change(&2),
        Err(Ok(DurError::GuardianChangeTooEarly))
    );

    env.ledger().set_timestamp(250);
    f.auth(&f.guardian, "apply_guardian_change", (2u64,));
    assert_eq!(
        client.try_apply_guardian_change(&2),
        Err(Err(InvokeError::Abort))
    );
    f.auth(&f.owner, "apply_guardian_change", (2u64,));
    client.apply_guardian_change(&2);
    f.assert_event(
        "guardian_applied",
        2u64,
        map![
            env,
            (
                Symbol::new(env, "old_guardian"),
                (&f.guardian).into_val(env)
            ),
            (
                Symbol::new(env, "new_guardian"),
                (&new_guardian).into_val(env)
            ),
        ],
    );
    let state = client.get_vault_state();
    assert_eq!(state.guardian, new_guardian);
    assert!(state.pending_guardian_change.is_none());
    assert_eq!(client.get_transfer(&first), first_record);
    assert_eq!(client.get_transfer(&second), second_record);
    f.auth(&f.guardian, "veto_transfer", (first,));
    assert_eq!(
        client.try_veto_transfer(&first),
        Err(Err(InvokeError::Abort))
    );
    f.auth(&new_guardian, "veto_transfer", (first,));
    client.veto_transfer(&first);
    f.auth(&f.owner, "execute_transfer", (second,));
    assert_eq!(
        client.try_execute_transfer(&second),
        Err(Ok(DurError::TransferTooEarly))
    );
    env.ledger().set_timestamp(290);
    f.auth(&f.owner, "execute_transfer", (second,));
    client.execute_transfer(&second);
    f.assert_balances(230, 0, 70);

    env.ledger().set_timestamp(u64::MAX);
    f.auth(&f.owner, "propose_guardian", (&f.guardian,));
    assert_eq!(
        client.try_propose_guardian(&f.guardian),
        Err(Ok(DurError::ArithmeticOverflow))
    );
    assert!(client.get_vault_state().pending_guardian_change.is_none());
}

#[test]
fn sac_failure_rolls_back_and_ttl_is_bounded() {
    let env = test_env();
    env.ledger().set_min_persistent_entry_ttl(10);
    env.ledger().set_min_temp_entry_ttl(10);
    env.ledger().set_max_entry_ttl(100);
    let f = Fixture::new(env);
    let env = &f.env;
    let client = f.client();
    let instance_ttl = || env.as_contract(&f.vault, || env.storage().instance().get_ttl());
    let receipt_ttl = |id| {
        env.as_contract(&f.vault, || {
            env.storage().persistent().get_ttl(&Key::Terminal(id))
        })
    };
    assert_eq!(env.storage().max_ttl(), 100);
    assert_eq!(instance_ttl(), 100);
    f.fund(300);
    f.mint(&f.recipient, i128::MAX);
    let id = f.queue(150);
    let pending = client.get_transfer(&id);
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 1);
    env.ledger().set_timestamp(165);
    assert_eq!(instance_ttl(), 99);

    f.auth(&f.owner, "send", (&f.recipient, 50i128, SendMode::Auto));
    assert!(client.try_send(&f.recipient, &50, &SendMode::Auto).is_err());
    f.assert_balances(150, 150, i128::MAX);
    assert_eq!(client.get_vault_state().effective_window_spent, 0);
    assert_eq!(instance_ttl(), 99);

    f.auth(&f.owner, "execute_transfer", (id,));
    assert!(client.try_execute_transfer(&id).is_err());
    assert!(env
        .events()
        .all()
        .filter_by_contract(&f.vault)
        .events()
        .is_empty());
    f.assert_balances(150, 150, i128::MAX);
    assert_eq!(f.asset().balance(&f.vault), 300);
    assert_eq!(client.get_transfer(&id), pending);
    assert_eq!(client.get_vault_state().active_ids, vec![env, id]);
    assert_eq!(instance_ttl(), 99);
    assert!(!env.as_contract(&f.vault, || env
        .storage()
        .persistent()
        .has(&Key::Terminal(id))));

    authorize(
        env,
        &f.recipient,
        &f.token,
        "burn",
        (&f.recipient, 150i128).into_val(env),
        &[],
    );
    f.asset().burn(&f.recipient, &150);
    f.auth(&f.owner, "execute_transfer", (id,));
    client.execute_transfer(&id);
    f.assert_balances(150, 0, i128::MAX);
    assert_eq!(f.asset().balance(&f.vault), 150);
    assert_eq!(instance_ttl(), 100);
    assert_eq!(receipt_ttl(id), 100);

    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 1);
    let entries = env.to_ledger_snapshot().ledger_entries;
    assert_eq!(client.get_transfer(&id).status, TransferStatus::Executed);
    assert_eq!(
        client.try_get_transfer(&(id + 1)),
        Err(Ok(DurError::UnknownTransfer))
    );
    assert_eq!(client.get_vault_state().locked, 0);
    assert_eq!(env.to_ledger_snapshot().ledger_entries, entries);
    assert_eq!(instance_ttl(), 99);
    assert_eq!(receipt_ttl(id), 99);
}
