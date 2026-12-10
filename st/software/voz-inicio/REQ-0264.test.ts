/**
 * Software-level test of REQ-0264 (docs/requirements/voz-inicio.md): Tras un fallo de voz, el aviso recuperable permanece en _captura_ hasta la siguiente pulsación del micrófono.
 *
 * @sdoc[REQ-0264]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - The recoverable notice is the panel's alert (role alert); its wording is open copy (D17). A new
 *   attempt is a new request for a voice credential.
 */
import { describe, expect, it } from 'vitest';
import {
  findAll,
  livePage,
  open,
  recovered,
  textOf,
  tokenCalls,
  useProduct,
  waitForState,
  type PageNode,
  type World,
} from '../../support/product';

useProduct();

/** The voice panel as the visitor sees it: what it holds, the orb's state, its texts and controls. */
function panel(world: World) {
  const [card] = findAll(livePage(world).render(), (node) => node.props['data-card'] === 'voice');
  const [section] = findAll([card!], (node) => node.type === 'section');
  const parts = section!.children.filter((child): child is PageNode => typeof child !== 'string');
  return {
    parts: parts.map((part) =>
      part.props['data-orb'] !== undefined
        ? `orb ${String(part.props['data-orb'])}`
        : part.type === 'button'
          ? 'mic'
          : part.props.role === 'alert'
            ? 'notice'
            : part.props.role === 'dialog'
              ? 'confirmation'
              : textOf(part),
    ),
    card: card!,
  };
}

/** A visitor in capture whose voice failed: while starting (refused), while active (dropped), by permission or by microphone. */
async function failed(cause: 'starting' | 'active' | 'denied' | 'no microphone') {
  const world = open();
  if (cause === 'starting') world.live.script = 'refuse';
  if (cause === 'denied') world.audio.permission = 'deny';
  if (cause === 'no microphone') world.audio.permission = 'none';
  if (cause === 'active') (await world.startVoice()).drop();
  else await world.visitor.pressMic();
  await recovered(world);
  return world;
}

describe('REQ-0264 — after a voice failure the recoverable notice stays in capture until the next press of the microphone', () => {
  it('happy: in capture with voice starting or active, when voice fails, the permission is denied or there is no microphone, the panel shows the orb (solving) with the recoverable notice', async () => {
    const shown = [];
    for (const cause of ['starting', 'active', 'denied', 'no microphone'] as const)
      shown.push(panel(await failed(cause)).parts);
    const notice = ['orb solving', 'MODO REPOSO ACTIVO', 'mic', 'notice'];
    expect(shown).toEqual([notice, notice, notice, notice]);
  });

  it('edge: with the recoverable notice shown, the visitor typing on keeps it', async () => {
    const world = await failed('active');
    await world.visitor.type('name', 'Ana');
    await world.visitor.type('phone', '+52 55 1234 5678');
    expect(panel(world).parts).toContain('notice');
  });

  it('error: with the recoverable notice shown, pressing the microphone removes it and starts a new attempt', async () => {
    const world = await failed('active');
    const attempts = tokenCalls(world).length;
    world.live.script = 'ready';
    await world.visitor.pressMic();
    await waitForState(world.controller, (state) => state.mode === 'voice-active');
    expect([panel(world).parts.includes('notice'), tokenCalls(world).length - attempts]).toEqual([false, 1]);
  });
});
