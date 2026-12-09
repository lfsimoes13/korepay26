import test from 'node:test';
import assert from 'node:assert/strict';
import { withTreasuryExecution, markTreasuryBroadcast, validateTreasuryOperation } from '../api/_treasury-policy-service.ts';
import { calculateLiquidity, NO_TREASURY_OPERATION, resolveLiquidityPolicy } from '../src/utils/liquidityPolicy.ts';

test('execution uses the same calculation and fresh snapshot as dashboard/simulator', async () => {
  const now=Date.now();
  const snapshot={timestamp:now,complete:true,solanaUsdt:1200,tronUsdt:0,solanaOperational:true,tronOperational:true,
    withdrawalLiabilityUsd:1000,pendingObligationsUsd:0,baseCollateralUsd:1000,visaObligationsUsd:100,otherAssetsUsd:10,
    rainSpendingPowerUsd:200,rainPendingChargesUsd:100,redemption:{verified:false,availableUsd:0,settledUsd:0}};
  const policy=resolveLiquidityPolicy();
  const operation={...NO_TREASURY_OPERATION,solanaDebitUsd:200,expectedCreditUsd:198,quotedAt:now};
  const state={snapshot,policy}; let reads=0;
  const result=await validateTreasuryOperation('ignored',operation,async()=>{reads++;return state;});
  assert.equal(reads,1);assert.equal(result.analysis.authorized,calculateLiquidity(snapshot,policy,operation).authorized);
  assert.equal(result.analysis.coverageAfterPct,100);
  await assert.rejects(validateTreasuryOperation('ignored',operation,async()=>({...state,snapshot:{...snapshot,pendingObligationsUsd:0.000001}})),/piso autorizado/);
});

test('execution lock serializes calls and retains ambiguous broadcasts', async () => {
  const previousFetch=globalThis.fetch;
  const oldUrl=process.env.SUPABASE_URL,oldKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL='https://example.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='test';
  let locked=false,deletes=0;
  globalThis.fetch=async (_url,init)=>{
    if(init.method==='POST'){if(locked)return {ok:false,status:409};locked=true;return {ok:true};}
    if(init.method==='DELETE'){locked=false;deletes++;return {ok:true};}
    return {ok:true};
  };
  try{
    await withTreasuryExecution(async()=>{
      await assert.rejects(withTreasuryExecution(async()=>true,Boolean),/andamento/);
      return true;
    },Boolean);
    assert.equal(deletes,1);assert.equal(locked,false);
    await assert.rejects(withTreasuryExecution(async()=>{throw new Error('preflight');},Boolean),/preflight/);
    assert.equal(locked,false);
    await assert.rejects(withTreasuryExecution(async()=>{await markTreasuryBroadcast(200);throw new Error('confirmation timeout');},Boolean),/timeout/);
    assert.equal(locked,true);
    await assert.rejects(withTreasuryExecution(async()=>true,Boolean),/andamento/);
  }finally{
    globalThis.fetch=previousFetch;
    if(oldUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=oldUrl;
    if(oldKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=oldKey;
  }
});
