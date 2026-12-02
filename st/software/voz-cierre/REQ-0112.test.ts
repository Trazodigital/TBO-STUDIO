/**
 * Software-level test of REQ-0112 (docs/requirements/voz-cierre.md): El fallo de conexión permite continuación manual.
 *
 * @sdoc[REQ-0112]
 *
 * Reaches the software only from outside (st/support/product.ts): the visitor and the browser
 * at capture, the two functions over their HTTP interfaces, and Gemini, the lead webhook, Loki and
 * Faro as the doubles the architecture declares.
 *
 * Assumptions (the bridge tester's, judged by the reviewer):
 * - Gemini's messages are scripted with their wire shape (setupComplete, toolCall,
 *   serverContent audio, goAway, a dropped socket); what Gemini decides to say is not under
 *   test.
 * - A network failure at the start is the browser's network down when the credential is asked
 *   for.
 */
import { describe, expect, it } from 'vitest';
import { atEmail, BRIEF, open, pause, recovered, tokenCalls, useProduct } from '../../support/product';

useProduct();

describe('REQ-0112 — a connection failure lets the visitor go on by hand', () => {
  it('happy: on a network failure, a credential failure or a GoAway, a recoverable error shows with the data available', async () => {
    const network = await atEmail();
    network.network.offline = true;
    await network.visitor.pressMic();
    const offline = await recovered(network);
    const credential = await atEmail();
    credential.outside.gemini.script = 'busy';
    await credential.visitor.pressMic();
    const refused = await recovered(credential);
    const goAway = await atEmail();
    (await goAway.startVoice()).goAway();
    const away = await recovered(goAway);
    expect([offline, refused, away].map((state) => [state.voiceError, state.values.name])).toEqual([
      [{ cause: 'failure', code: 'network' }, BRIEF.name],
      [{ cause: 'failure', code: 'provider_busy' }, BRIEF.name],
      [{ cause: 'go_away' }, BRIEF.name],
    ]);
    expect([network, credential, goAway].every((world) => world.page().includes('data-voice-error='))).toBe(true);
  });

  it('error: without pressing the microphone again, it does not reconnect', async () => {
    const world = open();
    (await world.startVoice()).goAway();
    await recovered(world);
    await pause(1000);
    expect([world.live.connects.length, tokenCalls(world).length, world.controller.getState().mode]).toEqual([
      1,
      1,
      'capture',
    ]);
  });
});
