/**
 * Software-level test of REQ-0265 (docs/requirements/voz-inicio.md): Fuera de _captura_, el _panel de voz_ conserva el aspecto de reposo sin botón de micrófono.
 *
 * @sdoc[REQ-0265]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - A send pending is lead-submitter never answering the browser (st/support/product.ts,
 *   openSilentLead).
 */
import { describe, expect, it } from 'vitest';
import {
  atReview,
  findAll,
  livePage,
  open,
  openSilentLead,
  recovered,
  settled,
  textOf,
  useProduct,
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

describe('REQ-0265 — outside capture, the voice panel keeps the look at rest with no microphone button', () => {
  it('happy: in the review, with a send pending or with the request accepted, the panel shows only the orb (solving) and MODO REPOSO ACTIVO', async () => {
    const review = await atReview();
    const inReview = panel(review).parts;
    const pending = await atReview(openSilentLead());
    await pending.visitor.submit();
    const whilePending = [pending.controller.getState().mode, panel(pending).parts];
    await review.visitor.submit();
    await settled(review);
    const atRest = ['orb solving', 'MODO REPOSO ACTIVO'];
    expect([inReview, whilePending, review.controller.getState().mode, panel(review).parts]).toEqual([
      atRest,
      ['submitting', atRest],
      'accepted',
      atRest,
    ]);
  });

  it('edge: with the recoverable notice shown in capture, moving on to the review leaves neither the notice nor the microphone button in the panel', async () => {
    const world = open();
    (await world.startVoice()).drop();
    await recovered(world);
    const inCapture = panel(world).parts;
    await world.visitor.captureAll();
    await world.visitor.review();
    expect([inCapture.includes('notice'), world.controller.getState().mode, panel(world).parts]).toEqual([
      true,
      'review',
      ['orb solving', 'MODO REPOSO ACTIVO'],
    ]);
  });
});
