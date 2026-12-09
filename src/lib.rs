#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, Executable, MuxedAddress, Vec,
};

const BALANCE_CAP: i128 = i64::MAX as i128;
const QUEUE_CAPACITY: u32 = 16;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum DurError {
    InvalidRole = 1,
    InvalidAsset = 2,
    InvalidPolicy = 3,
    InvalidAmount = 4,
    InvalidDepositor = 5,
    InvalidRecipient = 6,
    BalanceCapExceeded = 7,
    InsufficientAvailable = 8,
    QueueFull = 9,
    UnknownTransfer = 10,
    TransferFinalized = 11,
    TransferTooEarly = 12,
    GuardianChangePending = 13,
    UnknownGuardianChange = 14,
    GuardianChangeTooEarly = 15,
    ArithmeticOverflow = 16,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SendMode {
    Auto,
    QueueOnly,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SendOutcome {
    Instant,
    Queued(u64),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum TransferStatus {
    Pending,
    Vetoed,
    Cancelled,
    Executed,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TransferRecord {
    pub id: u64,
    pub recipient: Address,
    pub amount: i128,
    pub created_at: u64,
    pub execute_after: u64,
    pub status: TransferStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardianProposal {
    pub id: u64,
    pub new_guardian: Address,
    pub effective_after: u64,
}

// SDK 25.3.2 testutils cannot derive XDR conversion for Option<GuardianProposal>.
// Use the same Soroban map encoding on the host and the SDK's spec on Wasm.
macro_rules! vault_state {
    ($($field:ident: $ty:ident $(<$arg:ident>)?),+ $(,)?) => {
        #[cfg_attr(target_family = "wasm", contracttype)]
        #[derive(Clone, Debug, Eq, PartialEq)]
        pub struct VaultState {
            $(pub $field: $ty $(<$arg>)?),+
        }

        #[cfg(not(target_family = "wasm"))]
        const VAULT_STATE_FIELDS: &[&str] = &[$(stringify!($field)),+];

        #[cfg(not(target_family = "wasm"))]
        impl soroban_sdk::TryFromVal<Env, soroban_sdk::Val> for VaultState {
            type Error = soroban_sdk::ConversionError;

            fn try_from_val(env: &Env, value: &soroban_sdk::Val) -> Result<Self, Self::Error> {
                use soroban_sdk::{ConversionError, EnvBase, TryIntoVal, Val};

                let map = (*value).try_into().map_err(|_| ConversionError)?;
                let mut fields = [Val::VOID.to_val(); VAULT_STATE_FIELDS.len()];
                env.map_unpack_to_slice(map, VAULT_STATE_FIELDS, &mut fields)
                    .map_err(|_| ConversionError)?;
                let mut fields = fields.iter();
                Ok(Self {
                    $($field: fields.next().unwrap().try_into_val(env).map_err(|_| ConversionError)?),+
                })
            }
        }

        #[cfg(not(target_family = "wasm"))]
        impl soroban_sdk::TryFromVal<Env, VaultState> for soroban_sdk::Val {
            type Error = soroban_sdk::ConversionError;

            fn try_from_val(env: &Env, state: &VaultState) -> Result<Self, Self::Error> {
                use soroban_sdk::{ConversionError, EnvBase, TryIntoVal};

                let fields = [$((&state.$field).try_into_val(env).map_err(|_| ConversionError)?),+];
                Ok(env.map_new_from_slices(VAULT_STATE_FIELDS, &fields)
                    .map_err(|_| ConversionError)?.into())
            }
        }
    }
}

// Soroban map packing expects keys in lexicographic order.
vault_state! {
    active_ids: Vec<u64>,
    available: i128,
    effective_window_spent: i128,
    guardian: Address,
    instant_limit: i128,
    ledger_timestamp: u64,
    locked: i128,
    owner: Address,
    pending_guardian_change: Option<GuardianProposal>,
    remaining_instant_allowance: i128,
    rotation_delay: u64,
    token: Address,
    transfer_delay: u64,
    window_id: u64,
    window_secs: u64,
}

#[contractevent]
pub struct Deposit {
    #[topic]
    pub from: Address,
    pub amount: i128,
}

#[contractevent]
pub struct InstantSent {
    #[topic]
    pub recipient: Address,
    pub amount: i128,
    pub window_id: u64,
    pub window_spent: i128,
}

#[contractevent]
pub struct TransferQueued {
    #[topic]
    pub id: u64,
    pub recipient: Address,
    pub amount: i128,
    pub created_at: u64,
    pub execute_after: u64,
}

#[contractevent]
pub struct TransferClosed {
    #[topic]
    pub id: u64,
    pub recipient: Address,
    pub amount: i128,
    pub status: TransferStatus,
}

#[contractevent]
pub struct GuardianProposed {
    #[topic]
    pub id: u64,
    pub new_guardian: Address,
    pub effective_after: u64,
}

#[contractevent]
pub struct GuardianApplied {
    #[topic]
    pub id: u64,
    pub old_guardian: Address,
    pub new_guardian: Address,
}

#[contractevent]
pub struct GuardianCancelled {
    #[topic]
    pub id: u64,
    pub new_guardian: Address,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Config,
    Accounting,
    ActiveIds,
    Active(u64),
    Terminal(u64),
    LastTransferId,
    LastGuardianChangeId,
    GuardianProposal,
}

#[contracttype]
#[derive(Clone)]
struct Config {
    owner: Address,
    guardian: Address,
    token: Address,
    instant_limit: i128,
    window_secs: u64,
    transfer_delay: u64,
    rotation_delay: u64,
}

impl Config {
    fn load(env: &Env) -> Self {
        env.storage().instance().get(&Key::Config).unwrap()
    }
}

#[contracttype]
#[derive(Clone)]
struct Accounting {
    available: i128,
    locked: i128,
    window_id: u64,
    window_spent: i128,
}

impl Accounting {
    fn load(env: &Env) -> Self {
        env.storage().instance().get(&Key::Accounting).unwrap()
    }

    fn effective_window_spent(&self, window_id: u64) -> i128 {
        if self.window_id == window_id {
            self.window_spent
        } else {
            0
        }
    }
}

#[contract]
pub struct DurVault;

#[contractimpl]
impl DurVault {
    pub fn __constructor(
        env: Env,
        owner: Address,
        guardian: Address,
        token: Address,
        instant_limit: i128,
        window_secs: u64,
        transfer_delay: u64,
        rotation_delay: u64,
    ) {
        let vault = env.current_contract_address();
        if owner == guardian
            || owner == vault
            || guardian == vault
            || owner == token
            || guardian == token
        {
            panic_with_error!(&env, DurError::InvalidRole);
        }
        if token.executable() != Some(Executable::StellarAsset) {
            panic_with_error!(&env, DurError::InvalidAsset);
        }
        if !(0..=BALANCE_CAP).contains(&instant_limit)
            || window_secs == 0
            || transfer_delay == 0
            || transfer_delay >= rotation_delay
        {
            panic_with_error!(&env, DurError::InvalidPolicy);
        }

        let storage = env.storage().instance();
        storage.set(
            &Key::Config,
            &Config {
                owner,
                guardian,
                token,
                instant_limit,
                window_secs,
                transfer_delay,
                rotation_delay,
            },
        );
        storage.set(
            &Key::Accounting,
            &Accounting {
                available: 0,
                locked: 0,
                window_id: env.ledger().timestamp() / window_secs,
                window_spent: 0,
            },
        );
        storage.set(&Key::ActiveIds, &Vec::<u64>::new(&env));
        extend_ttl(&env, None);
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<(), DurError> {
        let vault = env.current_contract_address();
        if from == vault {
            return Err(DurError::InvalidDepositor);
        }
        from.require_auth();
        validate_amount(amount)?;

        let mut accounting = Accounting::load(&env);
        if accounting.available + accounting.locked + amount > BALANCE_CAP {
            return Err(DurError::BalanceCapExceeded);
        }

        let config = Config::load(&env);
        token::Client::new(&env, &config.token).transfer(
            &from,
            &MuxedAddress::from(vault),
            &amount,
        );
        accounting.available += amount;
        env.storage().instance().set(&Key::Accounting, &accounting);
        extend_ttl(&env, None);
        Deposit { from, amount }.publish(&env);
        Ok(())
    }

    pub fn send(
        env: Env,
        recipient: Address,
        amount: i128,
        mode: SendMode,
    ) -> Result<SendOutcome, DurError> {
        let config = Config::load(&env);
        config.owner.require_auth();
        let vault = env.current_contract_address();
        if recipient == vault {
            return Err(DurError::InvalidRecipient);
        }
        validate_amount(amount)?;

        let mut accounting = Accounting::load(&env);
        if amount > accounting.available {
            return Err(DurError::InsufficientAvailable);
        }

        let now = env.ledger().timestamp();
        let window_id = now / config.window_secs;
        let spent = accounting.effective_window_spent(window_id);
        let storage = env.storage().instance();
        accounting.available -= amount;
        if mode == SendMode::Auto && amount <= config.instant_limit - spent {
            accounting.window_id = window_id;
            accounting.window_spent = spent + amount;
            storage.set(&Key::Accounting, &accounting);
            token::Client::new(&env, &config.token).transfer(
                &vault,
                &MuxedAddress::from(&recipient),
                &amount,
            );
            extend_ttl(&env, None);
            InstantSent {
                recipient,
                amount,
                window_id,
                window_spent: accounting.window_spent,
            }
            .publish(&env);
            return Ok(SendOutcome::Instant);
        }

        let mut active_ids: Vec<u64> = storage.get(&Key::ActiveIds).unwrap();
        if active_ids.len() >= QUEUE_CAPACITY {
            return Err(DurError::QueueFull);
        }
        let execute_after = deadline(now, config.transfer_delay)?;
        let id = allocate_id(&env, &Key::LastTransferId)?;
        accounting.locked += amount;
        active_ids.push_back(id);
        storage.set(&Key::Accounting, &accounting);
        storage.set(&Key::ActiveIds, &active_ids);
        storage.set(
            &Key::Active(id),
            &TransferRecord {
                id,
                recipient: recipient.clone(),
                amount,
                created_at: now,
                execute_after,
                status: TransferStatus::Pending,
            },
        );
        extend_ttl(&env, None);
        TransferQueued {
            id,
            recipient,
            amount,
            created_at: now,
            execute_after,
        }
        .publish(&env);
        Ok(SendOutcome::Queued(id))
    }

    pub fn veto_transfer(env: Env, id: u64) -> Result<(), DurError> {
        let config = Config::load(&env);
        config.guardian.require_auth();
        close_transfer(&env, &config.token, id, TransferStatus::Vetoed)
    }

    pub fn cancel_transfer(env: Env, id: u64) -> Result<(), DurError> {
        let config = Config::load(&env);
        config.owner.require_auth();
        close_transfer(&env, &config.token, id, TransferStatus::Cancelled)
    }

    pub fn execute_transfer(env: Env, id: u64) -> Result<(), DurError> {
        let config = Config::load(&env);
        config.owner.require_auth();
        close_transfer(&env, &config.token, id, TransferStatus::Executed)
    }

    pub fn propose_guardian(env: Env, new_guardian: Address) -> Result<u64, DurError> {
        let config = Config::load(&env);
        config.owner.require_auth();
        if new_guardian == config.owner
            || new_guardian == config.guardian
            || new_guardian == env.current_contract_address()
            || new_guardian == config.token
        {
            return Err(DurError::InvalidRole);
        }
        let storage = env.storage().instance();
        if storage.has(&Key::GuardianProposal) {
            return Err(DurError::GuardianChangePending);
        }
        let effective_after = deadline(env.ledger().timestamp(), config.rotation_delay)?;
        let id = allocate_id(&env, &Key::LastGuardianChangeId)?;
        storage.set(
            &Key::GuardianProposal,
            &GuardianProposal {
                id,
                new_guardian: new_guardian.clone(),
                effective_after,
            },
        );
        extend_ttl(&env, None);
        GuardianProposed {
            id,
            new_guardian,
            effective_after,
        }
        .publish(&env);
        Ok(id)
    }

    pub fn apply_guardian_change(env: Env, id: u64) -> Result<(), DurError> {
        let mut config = Config::load(&env);
        config.owner.require_auth();
        let proposal = guardian_proposal(&env, id)?;
        if env.ledger().timestamp() < proposal.effective_after {
            return Err(DurError::GuardianChangeTooEarly);
        }

        let old_guardian = config.guardian;
        config.guardian = proposal.new_guardian.clone();
        let storage = env.storage().instance();
        storage.set(&Key::Config, &config);
        storage.remove(&Key::GuardianProposal);
        extend_ttl(&env, None);
        GuardianApplied {
            id,
            old_guardian,
            new_guardian: proposal.new_guardian,
        }
        .publish(&env);
        Ok(())
    }

    pub fn cancel_guardian_change(env: Env, id: u64) -> Result<(), DurError> {
        Config::load(&env).owner.require_auth();
        let proposal = guardian_proposal(&env, id)?;
        env.storage().instance().remove(&Key::GuardianProposal);
        extend_ttl(&env, None);
        GuardianCancelled {
            id,
            new_guardian: proposal.new_guardian,
        }
        .publish(&env);
        Ok(())
    }

    pub fn get_vault_state(env: Env) -> VaultState {
        let config = Config::load(&env);
        let accounting = Accounting::load(&env);
        let ledger_timestamp = env.ledger().timestamp();
        let window_id = ledger_timestamp / config.window_secs;
        let effective_window_spent = accounting.effective_window_spent(window_id);
        let storage = env.storage().instance();
        VaultState {
            owner: config.owner,
            guardian: config.guardian,
            token: config.token,
            instant_limit: config.instant_limit,
            window_secs: config.window_secs,
            transfer_delay: config.transfer_delay,
            rotation_delay: config.rotation_delay,
            available: accounting.available,
            locked: accounting.locked,
            active_ids: storage.get(&Key::ActiveIds).unwrap(),
            ledger_timestamp,
            window_id,
            effective_window_spent,
            remaining_instant_allowance: config.instant_limit - effective_window_spent,
            pending_guardian_change: storage.get(&Key::GuardianProposal),
        }
    }

    pub fn get_transfer(env: Env, id: u64) -> Result<TransferRecord, DurError> {
        env.storage()
            .instance()
            .get(&Key::Active(id))
            .or_else(|| env.storage().persistent().get(&Key::Terminal(id)))
            .ok_or(DurError::UnknownTransfer)
    }
}

fn validate_amount(amount: i128) -> Result<(), DurError> {
    if !(1..=BALANCE_CAP).contains(&amount) {
        return Err(DurError::InvalidAmount);
    }
    Ok(())
}

fn deadline(now: u64, delay: u64) -> Result<u64, DurError> {
    now.checked_add(delay).ok_or(DurError::ArithmeticOverflow)
}

fn allocate_id(env: &Env, key: &Key) -> Result<u64, DurError> {
    let storage = env.storage().instance();
    let last: u64 = storage.get(key).unwrap_or(0);
    let id = last.checked_add(1).ok_or(DurError::ArithmeticOverflow)?;
    storage.set(key, &id);
    Ok(id)
}

fn guardian_proposal(env: &Env, id: u64) -> Result<GuardianProposal, DurError> {
    env.storage()
        .instance()
        .get::<_, GuardianProposal>(&Key::GuardianProposal)
        .filter(|proposal| proposal.id == id)
        .ok_or(DurError::UnknownGuardianChange)
}

fn close_transfer(
    env: &Env,
    token: &Address,
    id: u64,
    status: TransferStatus,
) -> Result<(), DurError> {
    let instance = env.storage().instance();
    let persistent = env.storage().persistent();
    let active_key = Key::Active(id);
    let terminal_key = Key::Terminal(id);
    let Some(mut record) = instance.get::<_, TransferRecord>(&active_key) else {
        return Err(if persistent.has(&terminal_key) {
            DurError::TransferFinalized
        } else {
            DurError::UnknownTransfer
        });
    };
    let executing = status == TransferStatus::Executed;
    if executing && env.ledger().timestamp() < record.execute_after {
        return Err(DurError::TransferTooEarly);
    }

    let mut accounting = Accounting::load(env);
    accounting.locked -= record.amount;
    if !executing {
        accounting.available += record.amount;
    }
    let mut active_ids: Vec<u64> = instance.get(&Key::ActiveIds).unwrap();
    active_ids.remove(active_ids.first_index_of(id).unwrap());
    record.status = status;
    instance.set(&Key::Accounting, &accounting);
    instance.set(&Key::ActiveIds, &active_ids);
    instance.remove(&active_key);
    persistent.set(&terminal_key, &record);

    if executing {
        token::Client::new(env, token).transfer(
            &env.current_contract_address(),
            &MuxedAddress::from(&record.recipient),
            &record.amount,
        );
    }
    extend_ttl(env, Some(&terminal_key));
    TransferClosed {
        id,
        recipient: record.recipient,
        amount: record.amount,
        status: record.status,
    }
    .publish(env);
    Ok(())
}

fn extend_ttl(env: &Env, written_terminal: Option<&Key>) {
    let storage = env.storage();
    let extend_to = 120_000u32.min(storage.max_ttl());
    let threshold = 20_000u32.min(extend_to);
    storage.instance().extend_ttl(threshold, extend_to);
    if let Some(key) = written_terminal {
        storage.persistent().extend_ttl(key, threshold, extend_to);
    }
}

#[cfg(test)]
mod test;
