/**
 * End-to-end test of REQ-0010 (docs/requirements/sistema.md): El _visitante_ puede aportar datos mediante la interfaz de consulta.
 *
 * @sdoc[REQ-0010]
 *
 * Reaches the whole product only through its outside interfaces (st/support/product.ts): the
 * visitor and the browser at capture, token-request and lead-request over HTTP, and Gemini, the lead
 * webhook, Loki and Faro as the doubles the architecture declares.
 */
import { describe, expect, it } from 'vitest';
import { BRIEF, open, recovered, useProduct } from '../support/product';

useProduct();

describe('REQ-0010 — the visitor can give data through the consultation interface', () => {
  it('happy: entering the consultation, the contact fields are there', () => {
    const page = open().page();
    expect(['name', 'phone', 'company'].map((field) => page.includes(`name="${field}"`))).toEqual([true, true, true]);
  });

  it('edge: without using the microphone, the fields stay available', async () => {
    const world = open();
    await world.visitor.fillContact();
    expect([world.controller.getState().values.company, world.audio.tracks, world.trace]).toEqual([
      BRIEF.company,
      [],
      [],
    ]);
  });

  it('edge: on a device with no microphone, the contact fields are still available', async () => {
    const world = open();
    world.audio.permission = 'none';
    await world.visitor.pressMic();
    const recovery = await recovered(world);
    const page = world.page();
    await world.visitor.fillContact();
    expect([
      recovery.voiceError,
      ['name', 'phone', 'company'].map((field) => page.includes(`name="${field}"`)),
      world.controller.getState().step,
      world.controller.getState().values.company,
    ]).toEqual([{ cause: 'failure', code: 'mic_unavailable' }, [true, true, true], 'email', BRIEF.company]);
  });
});
