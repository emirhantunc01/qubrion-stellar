use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};

const SHARE: i128 = 100_0000000;

struct Demo {
    env: Env,
    token: Address,
    vault: Address,
    recipient: Address,
    users: [Address; 3],
    id: u64,
}

impl Demo {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1000);
        let admin = Address::generate(&env);
        let token = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let vault = env.register(Qubrion, (token.clone(),));
        let recipient = Address::generate(&env);
        let users = core::array::from_fn(|_| Address::generate(&env));
        for user in &users {
            token::StellarAssetClient::new(&env, &token).mint(user, &(2 * SHARE));
        }
        let id =
            QubrionClient::new(&env, &vault).create_pool(&admin, &recipient, &SHARE, &3, &1060);
        Self {
            env,
            token,
            vault,
            recipient,
            users,
            id,
        }
    }
    fn app(&self) -> QubrionClient<'_> {
        QubrionClient::new(&self.env, &self.vault)
    }
    fn balance(&self, who: &Address) -> i128 {
        token::Client::new(&self.env, &self.token).balance(who)
    }
    fn pool(&self) -> Pool {
        self.env
            .as_contract(&self.vault, || load(&self.env, self.id))
    }
}

#[test]
fn final_share_settles_once() {
    let d = Demo::new();
    let [a, b, c] = &d.users;
    d.app().contribute(&d.id, a);
    assert!(d.app().try_contribute(&d.id, a).is_err());
    d.app().contribute(&d.id, b);
    assert_eq!(d.balance(&d.vault), 2 * SHARE);
    assert_eq!(d.balance(&d.recipient), 0);
    d.env.ledger().set_timestamp(1060);
    d.app().contribute(&d.id, c);
    assert!(d.pool().completed);
    assert_eq!(d.balance(&d.vault), 0);
    assert_eq!(d.balance(&d.recipient), 3 * SHARE);
    d.env.ledger().set_timestamp(1061);
    assert!(d.app().try_refund(&d.id, a).is_err());
}

#[test]
fn expired_shares_can_be_claimed_once() {
    let d = Demo::new();
    let [a, b, c] = &d.users;
    d.app().contribute(&d.id, a);
    d.app().contribute(&d.id, b);
    d.env.ledger().set_timestamp(1060);
    assert!(d.app().try_refund(&d.id, a).is_err());
    d.env.ledger().set_timestamp(1061);
    assert!(d.app().try_contribute(&d.id, c).is_err());
    assert!(d.app().try_refund(&d.id, c).is_err());
    for user in [a, b] {
        let before = d.balance(user);
        d.app().refund(&d.id, user);
        assert_eq!(d.balance(user), before + SHARE);
        assert!(d.app().try_refund(&d.id, user).is_err());
    }
    assert_eq!(d.balance(&d.vault), 0);
    assert_eq!(d.balance(&d.recipient), 0);
}

#[test]
fn failed_final_payout_rolls_back_last_share() {
    let d = Demo::new();
    // Saturate the recipient balance so the token rejects the final transfer.
    token::StellarAssetClient::new(&d.env, &d.token).mint(&d.recipient, &i128::MAX);
    let [a, b, c] = &d.users;
    d.app().contribute(&d.id, a);
    d.app().contribute(&d.id, b);
    let before = d.balance(c);
    assert!(d.app().try_contribute(&d.id, c).is_err());
    assert_eq!(d.balance(c), before);
    assert_eq!(d.balance(&d.vault), 2 * SHARE);
    assert_eq!(d.pool().contributors.len(), 2);
    assert!(!d.pool().completed);
}
