/**
 * Software-level test of REQ-0263 (docs/requirements/voz-inicio.md): El _panel de voz_ muestra la conexión y la confirmación de una propuesta sólo mientras ocurren.
 *
 * @sdoc[REQ-0263]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A session still connecting is Gemini Live holding its setupComplete (st/support/product.ts,
 *   holdSetup); a failed one is the handshake refused. A manual conflict is a voice proposal for a
 *   field the visitor typed; it is resolved by keeping the visitor's datum and cancelled by the
 *   session closing on a failure.
 */
import { describe, expect, it } from 'vitest';
import {
  BRIEF,
  findAll,
  holdSetup,
  livePage,
  open,
  recovered,
  settle,
  textOf,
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

/** A voice session ready with a manual conflict: the visitor typed a company and the voice proposes another. */
async function withConflict() {
  const world = open();
  const session = await world.startVoice();
  await world.visitor.type('company', 'Manual SA');
  session.toolCall('call-company', 'company', BRIEF.company);
  await settle();
  return { world, session };
}

describe('REQ-0263 — the voice panel shows the connection and the confirmation of a proposal only while they happen', () => {
  it('happy: with voice at rest, pressing the microphone makes the panel say Conectando until the session is ready or fails', async () => {
    const ready = open();
    const held = holdSetup(ready);
    await ready.visitor.pressMic();
    await waitForState(ready.controller, (state) => state.mode === 'voice-starting');
    for (let round = 0; round < 50 && ready.live.sessions.length === 0; round += 1) await settle();
    await settle(); // the session is open; Gemini has not confirmed its setup yet
    const connecting = panel(ready).parts;
    held.release();
    await waitForState(ready.controller, (state) => state.mode === 'voice-active');
    const failing = open();
    failing.live.script = 'refuse';
    await failing.visitor.pressMic();
    const failingConnecting = panel(failing).parts;
    await recovered(failing);
    expect([connecting, panel(ready).parts, failingConnecting[1], panel(failing).parts.includes('Conectando')]).toEqual(
      [['orb solving', 'Conectando', 'mic'], ['orb listening', 'ESCUCHANDO VOZ ACTIVA', 'mic'], 'Conectando', false],
    );
  });

  it('happy: with the voice session ready, a manual conflict shows its confirmation in the panel until it is resolved or cancelled', async () => {
    const { world } = await withConflict();
    const shown = panel(world).parts;
    await world.visitor.type('message', 'Sigo escribiendo');
    expect([shown, panel(world).parts]).toEqual([
      ['orb listening', 'ESCUCHANDO VOZ ACTIVA', 'mic', 'confirmation'],
      ['orb listening', 'ESCUCHANDO VOZ ACTIVA', 'mic', 'confirmation'],
    ]);
  });

  it('edge: with the confirmation resolved or cancelled, the panel no longer shows it', async () => {
    const resolved = await withConflict();
    await resolved.world.visitor.decide('keep');
    await settle();
    const cancelled = await withConflict();
    cancelled.session.drop();
    await recovered(cancelled.world);
    expect([
      panel(resolved.world).parts.includes('confirmation'),
      panel(cancelled.world).parts.includes('confirmation'),
    ]).toEqual([false, false]);
  });
});
