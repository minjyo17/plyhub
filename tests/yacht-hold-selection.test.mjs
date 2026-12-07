import test from 'node:test'
import assert from 'node:assert/strict'
import { createHoldSelection } from '../examples/games/yacht/src/hold-selection.ts'

function setup() {
  const state = { key: 'room:me:1', held: [false,false,false,false,false], canSelect: true, canSend: true }
  const calls = []
  let ack
  const selection = createHoldSelection({ read: () => state, changed: () => {}, send: (index, held) => {
    calls.push({index,held}); state.canSend = false
    return new Promise(resolve => { ack = (success) => { if(success) state.held[index] = held; state.canSend = true; resolve(success) } })
  } })
  return {state,calls,selection,ack: success => ack(success)}
}
const settle = () => new Promise(resolve => setImmediate(resolve))

test('hold selection: immediate UI and serialized rapid changes converge to final intent', async () => {
  const {state,calls,selection,ack} = setup()
  selection.toggle(0); selection.toggle(1); selection.toggle(0)
  assert.deepEqual(selection.values,[false,true,false,false,false])
  assert.deepEqual(state.held,[false,false,false,false,false])
  assert.equal(calls.length,1)
  ack(true); await settle()
  assert.deepEqual(calls[1],{index:0,held:false})
  ack(true); await settle()
  assert.deepEqual(calls[2],{index:1,held:true})
  ack(true); await settle()
  assert.deepEqual(state.held,[false,true,false,false,false])
  assert.equal(selection.pending,false)
})
test('hold selection: denied writes roll back optimistic state', async () => {
  const {selection,ack} = setup()
  selection.toggle(2); assert.equal(selection.values[2],true)
  ack(false); await settle()
  assert.equal(selection.values[2],false)
  assert.equal(selection.pending,false)
})
test('hold selection: changed turn cancels queued input and ignores old completion', async () => {
  const {state,selection,ack,calls} = setup()
  selection.toggle(0); selection.toggle(1)
  state.key='room:opponent:0'; state.canSelect=false; selection.clear()
  ack(false); await settle()
  assert.equal(calls.length,1)
  assert.equal(selection.pending,false)
  assert.deepEqual(selection.values,[false,false,false,false,false])
  selection.toggle(2); assert.equal(calls.length,1)
})
test('hold selection: unrelated busy actions and invalid indexes cannot enqueue', () => {
  const {state,selection,calls} = setup()
  state.canSend=false; selection.toggle(0)
  state.canSend=true; selection.toggle(-1); selection.toggle(5); selection.toggle(1.5)
  assert.equal(calls.length,0)
})
