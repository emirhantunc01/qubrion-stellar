#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env, Vec};

#[contracttype]
#[derive(Clone)]
enum Key {
    Token,
    Next,
    Pool(u64),
}

#[contracttype]
#[derive(Clone)]
pub struct Pool {
    pub creator: Address,
    pub recipient: Address,
    pub share: i128,
    pub required: u32,
    pub deadline: u64,
    pub contributors: Vec<Address>,
    pub completed: bool,
}

#[contract]
pub struct Qubrion;

fn load(env: &Env, id: u64) -> Pool {
    env.storage()
        .persistent()
        .get(&Key::Pool(id))
        .expect("unknown pool")
}

fn asset(env: &Env) -> token::Client<'_> {
    let address: Address = env.storage().instance().get(&Key::Token).unwrap();
    token::Client::new(env, &address)
}

#[contractimpl]
impl Qubrion {
    // All pools use the same trusted asset, selected once at deployment.
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&Key::Token, &token);
    }

    pub fn create_pool(
        env: Env,
        creator: Address,
        recipient: Address,
        share: i128,
        required: u32,
        deadline: u64,
    ) -> u64 {
        creator.require_auth();
        assert!(
            recipient != env.current_contract_address(),
            "invalid recipient"
        );
        assert!(share > 0 && (2..=32).contains(&required), "invalid shares");
        share
            .checked_mul(i128::from(required))
            .expect("total overflow");
        assert!(deadline > env.ledger().timestamp(), "invalid deadline");
        let id: u64 = env.storage().instance().get(&Key::Next).unwrap_or(0);
        env.storage()
            .instance()
            .set(&Key::Next, &id.checked_add(1).unwrap());
        let pool = Pool {
            creator,
            recipient,
            share,
            required,
            deadline,
            contributors: Vec::new(&env),
            completed: false,
        };
        env.storage().persistent().set(&Key::Pool(id), &pool);
        id
    }

    pub fn contribute(env: Env, id: u64, contributor: Address) {
        contributor.require_auth();
        let mut pool = load(&env, id);
        assert!(
            !pool.completed && env.ledger().timestamp() <= pool.deadline,
            "closed"
        );
        assert!(!pool.contributors.contains(&contributor), "already paid");
        let vault = env.current_contract_address();
        let token = asset(&env);
        token.transfer(&contributor, &vault, &pool.share);
        pool.contributors.push_back(contributor);
        if pool.contributors.len() == pool.required {
            // If settlement fails, the last contribution rolls back with it.
            let total = pool.share * i128::from(pool.required);
            token.transfer(&vault, &pool.recipient, &total);
            pool.completed = true;
        }
        env.storage().persistent().set(&Key::Pool(id), &pool);
    }

    pub fn refund(env: Env, id: u64, contributor: Address) {
        contributor.require_auth();
        let mut pool = load(&env, id);
        assert!(
            !pool.completed && env.ledger().timestamp() > pool.deadline,
            "refund unavailable"
        );
        let index = pool
            .contributors
            .first_index_of(contributor.clone())
            .expect("no refundable share");
        pool.contributors.remove(index);
        env.storage().persistent().set(&Key::Pool(id), &pool);
        asset(&env).transfer(&env.current_contract_address(), &contributor, &pool.share);
    }
}

#[cfg(test)]
mod test;
