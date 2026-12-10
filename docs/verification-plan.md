# Verification plan

Stage 5 (SWE.4 BP1). The unit section is written before the first unit test
(enforce_test_first_skill). Other sections and components grow it; it is never
rewritten.

```yaml verification_plan
contract: verification_plan.v1
unit:
  techniques:
    - one test per acceptance criterion of the requirements the component meets
    - boundary values at every range limit of every input (min, max, just outside)
    - every error case of the acceptance criteria and every row of the design's outcome tables
    - test doubles for every call that leaves the unit (provider, log receiver, clock, timers, waitUntil)
    - security templates of the catalog at the trusted end of each boundary interface, marked @security
    - start-up stop on a missing or invalid required environment variable, marked @env
  pass_fail_criteria: every selected unit test passes; a failing test blocks the merge
  entry_criteria:
    - the detailed design of the component is merged
    - the component's tests and stubs are in a test-only commit and fail on the stubs (red run)
  exit_criteria:
    - every unit test passes
    - line coverage reaches the minimum below
  infrastructure:
    - Vitest 5.1.0 test runner on Node.js 24.22.3
    - vi.fn and vi.spyOn for test doubles; no database, network, process or real clock
    - '@vitest/coverage-v8 5.1.0 for coverage'
    - react-dom/server renderToStaticMarkup for the frontend screens, in the Node environment (no DOM test environment in the stack)
  selection: every unit test on every pull request
  regression: all unit tests run again on every change
  coverage: {metric: lines, minimum: 80}
  suites:
    unit:
      tool: vitest
      run: ./node_modules/.bin/vitest run --dir src --reporter=default --reporter=junit --outputFile.junit=reports/unit/junit.xml --coverage.enabled=true --coverage.provider=v8 --coverage.reporter=cobertura --coverage.reportOnFailure=true --coverage.reportsDirectory=reports/unit/coverage
      results: reports/unit/junit.xml
      coverage: reports/unit/coverage/cobertura-coverage.xml
      test_files: ["**/*.test.ts", "**/*.test.tsx"]
integration:
  techniques:
    - one component test file per component, through its own interfaces only, with the test double the architecture declares at every other end
    - one integration test file per approved sequence diagram, following its messages across the real components, with only the external actors doubled
    - depth full - each flow's error path and every invariant the components can show, each interaction once, never a rule a unit test already shows
    - per observability requirement, a test marked @sdoc that captures the emitted events at the in-memory telemetry sink (Faro) and the in-memory log sink (Loki) and asserts each by name, requirement and correlation id
    - per requirement measured by the integration suite, a test that measures its metric and writes the value, in its threshold's unit, to the suite's measurements files
  pass_fail_criteria: every component and integration test passes and every measured value meets its threshold; a failing test blocks the merge and is fixed in the code, never in the test
  entry_criteria:
    - every unit test passes
    - the composition roots src/api/voice-token.ts and src/api/lead.ts, and the frontend factories src/main.tsx wires, exist
  exit_criteria:
    - every component, every approved flow and every step of the order has a passing test
    - every interface between two components is crossed by a message of a tested flow
    - every event of every observability requirement is asserted by a passing @sdoc test
    - every requirement measured by the integration suite has a value that meets its threshold
  infrastructure:
    - Vitest 5.1.0 test runner on Node.js 24.22.3, in the Node environment (no DOM test environment in the stack), test files in parallel
    - fake Gemini token source - an in-memory Gemini auth_tokens endpoint behind the global fetch the real @google/genai 3.2.0 client calls
    - fake lead webhook - an in-memory Apps Script Web App behind the global fetch, answering a receipt through one 302 as Apps Script does
    - in-memory log sink - an in-memory Loki push endpoint behind the global fetch, and the functions' standard output captured
    - in-memory telemetry sink - the initializeFaro seam of flow-telemetry, running the frontend's own beforeSend on each item
    - scripted Gemini Live session - the GoogleGenAI client factory of live-channel
    - scripted visitor - the visitor's actions through the capture controller, and a scripted microphone and speakers at audio-io's AudioBrowser
    - stub token issuer and stub lead submitter - canned answers of /api/voice-token and /api/lead, for the frontend's component test only
    - the Vercel request context (waitUntil, no deadline) in place of the Vercel runtime
    - react-dom/server renderToStaticMarkup for what the visitor sees
    - scripted browser objects of the presentation, which crosses no interface of its own - a scripted video element behind background-video's driver, whose result waits until the test asks for it, a scripted window behind page-scroller's ScrollPort and a scripted prefers-reduced-motion query; the whole page wired as src/main.tsx wires it, with BackgroundVideo's mount effect run on the scripted video since renderToStaticMarkup runs no effect
  regression: every component and integration test runs again on every change, since every flow file starts the whole product; the shared world is it/support/world.ts
  order:
    - step: token-issuer alone, behind its composition root
      components: [token-issuer]
      preconditions:
        - the fake Gemini token source and the in-memory log sink answer behind the global fetch
        - the Vercel request context is installed
        - token-issuer cold-started with valid settings
      selection: [token-issuer]
    - step: lead-submitter alone, behind its composition root
      components: [lead-submitter]
      preconditions:
        - the fake lead webhook and the in-memory log sink answer behind the global fetch
        - the Vercel request context is installed
        - lead-submitter cold-started with valid settings
      selection: [lead-submitter]
    - step: frontend alone, wired as src/main.tsx wires it
      components: [frontend]
      preconditions:
        - the stub token issuer and the stub lead submitter answer behind the browser's fetch
        - the scripted Gemini Live session, microphone and speakers are in place
        - the in-memory telemetry sink is reached through a valid Faro URL
        - the scripted video, window and reduced-motion query are in place
      selection: [frontend, presentacion]
    - step: frontend joins token-issuer over token-request
      components: [frontend, token-issuer]
      preconditions:
        - the token-issuer and frontend steps pass
        - the browser's fetch hands /api/voice-token to token-issuer in process
      selection: [contacto, correo, preguntas-proyecto, voz-inicio, voz-campos, voz-cierre]
    - step: frontend joins lead-submitter over lead-request
      components: [frontend, lead-submitter]
      preconditions:
        - the lead-submitter and frontend steps pass
        - the browser's fetch hands /api/lead to lead-submitter in process
      selection: [envio]
    - step: the whole product
      components: [frontend, token-issuer, lead-submitter]
      preconditions:
        - the two joining steps pass
      selection: [mensaje-brief, recorrido-general]
  suites:
    integration:
      tool: vitest
      run: ./node_modules/.bin/vitest run --dir it --reporter=default --reporter=junit --outputFile.junit=reports/integration/junit.xml
      results: reports/integration/junit.xml
      measurements: reports/integration/measurements/*.json
      test_files: ["**/*.test.ts"]
software:
  techniques:
    - one test file per software-level requirement (st/software/<requirement file>/REQ-XXXX.test.ts), marked @sdoc, with one test per acceptance criterion - happy, edge and error - and each criterion tested once
    - one end-to-end test file per system-level requirement (st/e2e/REQ-XXXX.test.ts), marked @sdoc, one test per acceptance criterion
    - every test reaches the integrated product from outside - the visitor and the browser at capture, /api/voice-token and /api/lead over HTTP, and Gemini, the lead webhook, Loki and Faro as the doubles the architecture declares (st/support/product.ts, reusing it/support/world.ts unchanged) - with one exception, the option selector, since the stack has no DOM - operateSelector imports the selector's own rule nextSelectView (src/frontend/glass-select) and computes the selector's view itself, so the tests of REQ-0047, REQ-0048, REQ-0051 and the first two of REQ-0056 check that unit rule (also covered by src/frontend/glass-select.test.ts), not the selector the page renders; the options, order and highlight the page's own selector renders (REQ-0052, REQ-0056) are read through livePage, which evaluates the page's component tree (CaptureApp, as src/main.tsx mounts it) with a minimal hooks dispatcher in place of react-dom
    - the presentation (change request 44) is reached the same way, from outside, through the browser around the page (st/support/product.ts, openSite) - the page is LandingPage as src/main.tsx mounts it, its own component tree evaluated by livePage with its effects run (BackgroundVideo drives the scripted <video>, SiteNavigation listens to the document's keys, AdvantagesSection is watched by the scripted IntersectionObserver), and the visitor acts only as a browser lets them - wheel, swipe, keys, scrollbar, presses on the page's elements, the address' fragment and the reduced-motion preference; with no browser engine in the stack, the layout is a scripted one, a smooth scroll is taken as done at once and what the page shows is read from the elements it renders, their attributes and their Tailwind classes (lg is 1024 px)
    - per security requirement measured by the security suite, a test file (st/security/REQ-XXXX.test.ts) that runs the flow's acceptance cases with decoy data and counts every protected value found in the telemetry items the receivers got, written as measurements.v1 in the threshold's unit, filtraciones
    - per observability requirement, one alert-rule definition per watched_by entry under observability/, marked @sdoc, in the Grafana Loki ruler format
    - constraint requirements (REQ-0027, REQ-0028, REQ-0029, REQ-0210, REQ-0211, REQ-0231, REQ-0232, REQ-0233) need no software test
  pass_fail_criteria: every software-level, end-to-end and security test passes and every measured value meets its threshold; a failing test blocks the release and is fixed in the code, never in the test
  entry_criteria:
    - every unit, component and integration test passes
    - the composition roots src/api/voice-token.ts and src/api/lead.ts, and the frontend factories src/main.tsx wires, exist
  exit_criteria:
    - every software-level requirement that is not a constraint has a passing @sdoc test in the software suite or a measured value that meets its threshold
    - every system-level requirement has a passing @sdoc test in the e2e suite
    - every security requirement of the security suite has a measurement of 0 filtraciones
    - every observability requirement is named by a definition under observability/
  infrastructure:
    - Vitest 5.1.0 test runner on Node.js 24.22.3, in the Node environment (no DOM test environment in the stack), test files in parallel; Playwright, the stack's browser runner, is not installed, so the e2e suite runs on Vitest too
    - the integration world (it/support/world.ts) - fake Gemini token source, fake lead webhook, in-memory Loki and standard output, in-memory Faro sink running the frontend's beforeSend, scripted Gemini Live session, scripted microphone and speakers, scripted visitor - and react-dom/server renderToStaticMarkup for the page
    - st/support/product.ts - opens the product, places the visitor at each step, holds or tampers with the browser's network (silent server, silent issuer, invalid email in transit), holds a Live setup, and counts leaks against decoy data; for the presentation, opens the whole site (openSite) in a scripted browser window - a 1000 px window over a fixed layout of the panel track, the inquiry, advantages, questions and footer, the document, the <video>, the reduced-motion query and the IntersectionObserver - on a fake clock (Vitest fake timers, advancing with real time) so a glide, a stop and the browser's frames run in test time
    - decoy data - CANARY_BRIEF and CANARY_SETTINGS (decoy Gemini key, webhook secret and Loki token), test data only
  selection: every software-level, end-to-end and security test on every pull request to main and before every release
  regression: all three suites run again in full on every change, since every test file starts the whole product
  time_budget: {suite_seconds: 600}
  order: [software, e2e, security]
  suites:
    software:
      tool: vitest
      run: ./node_modules/.bin/vitest run --dir st/software --reporter=default --reporter=junit --outputFile.junit=reports/software/junit.xml
      results: reports/software/junit.xml
      test_files: ["**/*.test.ts"]
    e2e:
      tool: vitest
      run: ./node_modules/.bin/vitest run --dir st/e2e --reporter=default --reporter=junit --outputFile.junit=reports/e2e/junit.xml
      results: reports/e2e/junit.xml
      test_files: ["e2e/**/*.test.ts"]
    security:
      tool: vitest
      run: ./node_modules/.bin/vitest run --dir st/security --reporter=default --reporter=junit --outputFile.junit=reports/security/junit.xml
      results: reports/security/junit.xml
      measurements: reports/security/measurements/*.json
      test_files: ["security/**/*.test.ts"]
validation:
  selection: every automated scenario before every release, on the staging deployment of exactly what is released; every guided demo before a release that affects its wish, run by the architect, who accepts the release on TBO's behalf. Never in pull request CI.
  regression: every automated scenario runs again at every release; a guided demo runs again whenever the release affects its wish (a release that changes what the customer gets affects every wish)
  suites:
    validation:
      tool: playwright
      run: ./node_modules/.bin/playwright test
      results: reports/validation/junit.xml
      test_files: ["**/*.test.ts"]
  scenarios:
    - scenario: validation/scenarios/w01-start-an-inquiry.test.ts
      technique: acceptance test
      pass_fail_criteria: 'the visitor first meets TBO''s presentation, which tells the kinds of project TBO takes on without completing any data; from it they reach the inquiry by scrolling, by the navigation and by an arrow, finding the contact form and the voice option at hand; and the first question offers the six kinds of project TBO takes on'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w02-share-contact-details.test.ts
      technique: acceptance test
      pass_fail_criteria: 'without a name or a well-formed e-mail the visitor is told so and does not move on, the other details stay, and a personal e-mail address is accepted'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w03-describe-the-project.test.ts
      technique: acceptance test
      pass_fail_criteria: 'the four questions are answered by choosing an option or skipped, opening and closing a list never moves on, and every skipped answer reads Sin especificar in the summary'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w04-message-and-summary.test.ts
      technique: acceptance test
      pass_fail_criteria: 'a message of several lines, or none, leads to TU BRIEF showing every detail given and Sin especificar for every empty one'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w05-send-by-hand.test.ts
      technique: acceptance test
      pass_fail_criteria: 'typed from start to end with no account and no voice, the visitor sees the acceptance and one row with their name, e-mail and answers appears in the staging test sheet'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
        - 'the CSV export address of the staging test sheet in TBO_STAGING_SHEET_CSV_URL'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w10-decide-when-to-send.test.ts
      technique: acceptance test
      pass_fail_criteria: 'nothing is sent to TBO until the visitor presses ENVIAR SOLICITUD on TU BRIEF, and Enter in the contact form only moves on'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w11-one-send-while-pending.test.ts
      technique: acceptance test
      pass_fail_criteria: 'pressing send again while the first send is pending sends nothing more: one request, one row in the sheet'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
        - 'the CSV export address of the staging test sheet in TBO_STAGING_SHEET_CSV_URL'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w12-only-valid-requests-arrive.test.ts
      technique: acceptance test
      pass_fail_criteria: 'a request without a name, without a well-formed e-mail or with an answer outside the catalogs, posted straight to the product, is turned away and no row for it appears in the sheet'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
        - 'the CSV export address of the staging test sheet in TBO_STAGING_SHEET_CSV_URL'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w13-clear-acceptance.test.ts
      technique: acceptance test
      pass_fail_criteria: 'the acceptance stays on screen longer than the old 3.5-second reset and the inquiry is closed, with no way to send it again'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w14-keep-and-retry.test.ts
      technique: acceptance test
      pass_fail_criteria: 'after a dropped connection or a server that never answers within ten seconds, the summary is intact and sending it again is possible; the retried inquiry reaches the sheet'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
        - 'the CSV export address of the staging test sheet in TBO_STAGING_SHEET_CSV_URL'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w20-keep-data-when-voice-fails.test.ts
      technique: acceptance test
      pass_fail_criteria: 'when the voice credential cannot be obtained or the voice connection is cut, what the visitor typed stays and they finish the inquiry by writing'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w21-control-each-voice-start.test.ts
      technique: acceptance test
      pass_fail_criteria: 'with the microphone refused no voice credential is asked for; one press asks for at most one credential, even if pressed again while it starts, and a failure is never retried by itself'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w22-stable-summary-and-correction.test.ts
      technique: acceptance test
      pass_fail_criteria: 'going back from TU BRIEF keeps every detail, a correction shows in the new summary, a wrong e-mail is caught before it, and the summary does not change by itself'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w23-scroll-through-the-presentation.test.ts
      technique: acceptance test
      pass_fail_criteria: 'the three narrative panels come first, in order; one gesture moves one panel and centres it; only the second and third panels have an arrow, and it leads to the inquiry; a section that fits the window is centred, a taller one is left alone; the footer is reached whole; and the page never moves by itself while the visitor writes in the inquiry'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w24-reach-every-section.test.ts
      technique: acceptance test
      pass_fail_criteria: 'every link, menu included, leads to one of the four sections that exist or to one of the two GitHub profiles in another tab; the navbar shows only its sections and MENU and scrolls away; the navbar, the footer and the menu each reach every section; the menu holds the page still and closes with Cerrar, Escape or a section; and moving around or opening GitHub keeps the inquiry and sends nothing'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w25-advantages-and-questions.test.ts
      technique: acceptance test
      pass_fail_criteria: 'the advantages are a title and three cards; there are six questions, the first open and never two at once; the sixth names the kinds of project the inquiry offers; no text promises a reply time or quotes a figure; and the footer holds only the brand, a line, the four sections, the copyright and the two GitHub links'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w26-clean-voice-panel.test.ts
      technique: acceptance test
      pass_fail_criteria: 'at rest the voice panel holds only the orb, MODO REPOSO ACTIVO and the microphone, with no heading, provider badge or text box; Conectando shows only while voice starts; a failure notice stays until the next press; and in TU BRIEF the panel is at rest without the microphone'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w27-reduced-motion.test.ts
      technique: acceptance test
      pass_fail_criteria: 'with reduced motion asked for before loading or with the page open, the video is paused and no animation runs on arrival, between panels, in the menu or when a link is followed, the page jumps at once, the voice panel still shows its state and nothing typed is lost'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w28-own-look-and-resources.test.ts
      technique: acceptance test
      pass_fail_criteria: 'no font is downloaded and every picture, video and style comes from the product itself, with system fonts; without the video the whole page is there and the inquiry works; and from 1024 px the voice panel is to the right of the form, below it after the form'
      entry_criteria:
        - 'the release deployed to staging and its address in TBO_STAGING_URL'
        - 'Playwright''s Chromium installed on the release machine (./node_modules/.bin/playwright install chromium)'
      environment: 'staging - the release on a Vercel Preview deployment with its own test lead webhook writing to a test sheet kept apart from the commercial one, the real Gemini key and the real Grafana Loki and Faro; Chromium driven by Playwright from the release machine, with a fake microphone'
    - scenario: validation/scenarios/w06-switch-voice-and-typing-demo.md
      technique: guided demo
      pass_fail_criteria: 'the summary holds exactly what was said and what was written, in one inquiry'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w07-voluntary-private-voice-demo.md
      technique: guided demo
      pass_fail_criteria: 'voice starts only when the visitor presses the microphone, the browser asks permission before any credential, and the permanent key never reaches the browser'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w08-voice-data-in-the-form-demo.md
      technique: guided demo
      pass_fail_criteria: 'only what the visitor accepts from the assistant appears in the form, and a value typed by hand is never replaced without asking'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w09-understand-voice-failures-demo.md
      technique: guided demo
      pass_fail_criteria: 'the architect, as a visitor, understands every voice failure notice and knows how to go on, and voice is never reconnected by itself'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w13-confirmation-wording-demo.md
      technique: guided demo
      pass_fail_criteria: 'the confirmation says the request was received and promises no follow-up the product cannot guarantee'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w15-useful-requests-for-sales-demo.md
      technique: guided demo
      pass_fail_criteria: 'reading only the test sheet, the architect could start the commercial conversation with every visitor'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w16-failures-without-personal-data-demo.md
      technique: guided demo
      pass_fail_criteria: 'a provoked submission failure and a voice failure both show in Grafana, and searching for every personal test detail finds nothing'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w17-capture-only-demo.md
      technique: guided demo
      pass_fail_criteria: 'the product offers nothing beyond capturing the inquiry: no account, payment, quote, scoring or commercial panel (assumption: the crew''s reading)'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w18-simple-no-own-storage-demo.md
      technique: guided demo
      pass_fail_criteria: 'the deployment publishes only the page and its two services, with no database of its own, and the inquiry lives only in the destination sheet (assumption: the crew''s reading)'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w19-product-before-technology-demo.md
      technique: guided demo
      pass_fail_criteria: 'the product definition names no hosting provider and the technology and deployment were chosen in a separate, later, approved decision (assumption: the crew''s reading)'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w20-voice-drop-mid-session-demo.md
      technique: guided demo
      pass_fail_criteria: 'after the voice is cut mid-inquiry nothing dictated is lost, voice is not reconnected by itself, and the inquiry finished by writing reaches the sheet'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w23-presentation-feel-demo.md
      technique: guided demo
      pass_fail_criteria: 'on a desktop and a phone, the architect goes through the panels with the fog fade, sections settle in the centre and taller ones scroll freely, and the page never takes control away while the inquiry is being completed'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, real Gemini key and real Grafana; a desktop browser with a real microphone and a phone, run by the architect'
    - scenario: validation/scenarios/w25-texts-say-only-what-it-does-demo.md
      technique: guided demo
      pass_fail_criteria: 'reading every text on the page, the architect finds no claim the product does not keep, no reply time, no figure and no missing integration, and the texts are the ones approved at checkpoint 2 (assumption: the crew''s reading)'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment; a desktop browser, run by the architect'
    - scenario: validation/scenarios/w26-voice-panel-states-demo.md
      technique: guided demo
      pass_fail_criteria: 'in every voice state, with real voice, the architect tells at a glance what the voice is doing and the panel shows nothing else; in review, sending and acceptance it stays clean without the microphone'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, test webhook and test sheet, real Gemini key and real Grafana; a desktop browser with a real microphone, run by the architect'
    - scenario: validation/scenarios/w27-reduced-motion-demo.md
      technique: guided demo
      pass_fail_criteria: 'with the system''s reduce-motion preference turned on while the page is open, and again after reloading, nothing moves by itself, the orb is still, the voice panel still shows its state and the whole page can be used'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment, real Gemini key and real Grafana; a desktop browser with a real microphone on a system whose reduce-motion preference can be changed, run by the architect'
    - scenario: validation/scenarios/w28-silk-veil-look-demo.md
      technique: guided demo
      pass_fail_criteria: 'side by side with the Leadwebsite prototype, the architect recognises its Silk Veil Liquid Glass look across the page, the inquiry splits about three quarters and one quarter from 1024 px, the background stays #0D1722 without the video, and the only differences are the ones change request 44 asks for (assumption: the crew''s reading)'
      entry_criteria:
        - 'the release deployed to staging'
        - 'every automated scenario passed'
      environment: 'staging - the same Preview deployment and the Leadwebsite prototype open side by side in one desktop browser, run by the architect'
```

## Assumptions of the unit tests

Settled by the tester without asking (derive_unit_tests_plugin, *Ask*); the
reviewer agent judges each one.

- **Coverage** — line coverage, minimum 80 %, over `src/`. The Cobertura
  report is written even when tests fail (`coverage.reportOnFailure`), so a
  red run still leaves the coverage file the gates read.
- **Time budget** — the default (120 s for the suite, 0.5 s per test); no
  tighter budget was asked for.

### token-issuer

Tests in `src/token-issuer/`.

- **Signatures.** Taken from the units' inputs and outputs, one module per
  unit named after it: `guardTokenRequest({method, declaredBodyLength, body})`
  → `{verdict, bodyBytesRead}`; `readIssuerConfig(env)` → a frozen
  `{mode: 'ready', geminiApiKey, sessionStartWindowSeconds,
  tokenExpirySeconds, loki}` or `{mode: 'unconfigured', reason, loki}`, the
  reason naming the setting, never its value; `buildLiveConnectConstraints()`;
  `geminiClientOptions(apiKey)` and `createGeminiTokenSource({authTokens,
  now}).issue({sessionStartWindowSeconds, tokenExpirySeconds})` →
  `{outcome, upstreamWaitMs}`; `buildTokenResponse(outcome, correlationId)` →
  `{response, status}`; `createTokenLogSink({loki, destination, fetch, now,
  timeLeftMs, abortAfter})` with `record({event, correlationId, outcome,
  status, elapsedMs})` and `push()` → `{pushWaitMs}`; the composition root
  `src/api/voice-token.ts` default-exports `{fetch(request)}`.
- **Seams.** The handler is `handleVoiceTokenRequest(request, deps)` in
  `src/token-issuer/voice-token-handler.ts`, returning `{response,
  correlationId}`, with deps `{config, tokenSource, logSink, waitUntil,
  newCorrelationId, now}`; the composition root
  `src/api/voice-token.ts` (stage 6) wires the real adapters. Doubles replace
  only what leaves the component: the Gemini `authTokens` port, the log sink,
  `waitUntil`, the correlation id generator, the clock, the Loki `fetch`, the
  standard-output destination, the time left before the deadline and the
  abort timer. `token-request-guard` and `token-response` run for real inside
  the handler tests.
- **Guard.** A `Content-Length` that is not a number reaches the guard as
  `NaN`; a negative declared length is refused; a first chunk above 65536
  bytes is refused and nothing after it is read (D1).
- **Gemini token source.** Windows just outside 1..86400 s are refused by the
  unit as `failed` without calling Gemini; times are written with
  `toISOString()`; the SDK's 5000 ms timeout surfaces as an error named
  `AbortError` (to verify in integration, D4); a 429 is an `ApiError` with
  `status: 429`.
- **Constraints.** `llenar_campo` takes `campo` (enum of the nine field keys)
  and `valor`, both required (frontend D1); only a non-blank base instruction
  is checked, its wording being open (frontend D16). The declaration is the
  frontend field-catalog's export `llenarCampoDeclaration`
  (`src/frontend/field-catalog.ts`), carried unchanged and compared by deep
  equality (D3); `valor`'s description lists every code of the four catalogs
  (frontend D1).
- **Loki settings.** Invalid means a push URL that is not `https://`, or a
  blank user or token.
- **Log sink.** An elapsed time outside 0..10000 ms is written without
  `elapsed_ms`; a negative time left skips the push; a time left above
  10000 ms is still bounded at 2000 ms. The literal `requirement`
  (`REQ-0183`), `component` and `correlation_id` are checked on `.start`,
  `.end` and `.error` alike. Each line reaches standard output
  when recorded; Loki gets one push on `push()`; `pushWaitMs` is the time
  the push took on the sink's clock.
- **Handler.** A log sink that throws while recording never turns the answer
  into an error (REQ-0087); a client-sent `X-Correlation-Id` is ignored (D6).
- **Start-up stop.** Shown at the composition root: a required setting
  missing or invalid at cold start gives 503 `voice_unavailable` and Gemini is
  never called; the GoogleGenAI client and `waitUntil` are the only module
  doubles.
- **Cold-start cost.** The composition-root tests import the module graph once
  in a `beforeAll`, outside every test, so the first test does not carry the
  one-time transform and load of `src/api/voice-token.ts` and its dependencies
  (`@google/genai`, `@vercel/functions`) against the 0.5 s budget; each test
  still cold-starts a fresh instance (`vi.resetModules()`), and the doubles are
  cleared after the warm-up so no test sees its calls.
- **Measurements.** No requirement the component meets is measured by the
  *unit* suite (REQ-0087 integration, REQ-0181 security): no measurement test.

### lead-submitter

Tests and stubs in `src/lead-submitter/`, one module per unit named after it.

- **Signatures.** Taken from the units' inputs and outputs:
  `guardLeadRequest({method, contentType, declaredBodyLength, body})` →
  `{verdict, bodyBytesAccepted}`; `checkLeadBrief(json)` →
  `{result, invalidFieldCount}`; `readSubmitterConfig(env)` → a frozen
  `{mode: 'ready', webhookUrl, webhookSecret, loki}` or `{mode: 'unconfigured',
  reason, loki}`, the reason naming the setting, never its value (as
  token-issuer's); `neutralizeCellText(value)`; `classifyReceipt({status,
  contentType, body})` → `{verdict, answerBytesRead}`;
  `createLeadWebhookClient({fetch, abortAfter, now}).deliver(brief, webhookUrl,
  webhookSecret)` → `{outcome, upstreamWaitMs, redirectsFollowed}`;
  `buildLeadResponse(outcome, correlationId)` → `{response, status}`;
  `createLeadLogSink({loki, destination, fetch, now, timeLeftMs, abortAfter})`
  with `record({event, correlationId, outcome, status, upstreamStatus,
  elapsedMs})` and `push()` → `{pushWaitMs}`; the composition root
  `src/api/lead.ts` default-exports `{fetch(request)}`.
- **Seams.** The handler is `handleLeadRequest(request, deps)` in
  `src/lead-submitter/lead-handler.ts`, with deps `{config, webhookClient,
  logSink, waitUntil, newCorrelationId, now}`. Doubles replace only what leaves
  the component: the webhook client port (*fake lead webhook*), the log sink
  (*in-memory log sink*), `waitUntil`, the correlation id generator and the
  clock; inside the webhook client, the `fetch`, the 8000 ms abort signal and
  the clock; inside the sink, Loki's `fetch`, standard output, the clock, the
  time left and the abort timer. `lead-request-guard`, `lead-brief-schema` and
  `lead-response` run for real in the handler tests; `cell-text-neutralizer`
  and `receipt-classifier` run for real in the webhook client tests.
- **Guard.** A `Content-Length` that is not a number reaches the guard as
  `NaN`; a negative declared length is treated the same, `body_too_large`
  without reading the body; JSON of any shape is accepted by the guard and
  judged by the schema.
- **Schema.** A catalog value must match exactly after trim; the order of
  `fields` is not asserted; a payload that is not an object is invalid without
  asserting which names it lists.
- **Receipt classifier.** The `Content-Type` `text/html` is compared
  case-insensitively and without parameters; the answer of a non-2xx is not
  read (0 bytes); a JSON error is a top-level `ok: false` or `error` member
  (D5); the bytes read stay at most 16384 even when one more byte had to be
  seen to know the answer is longer.
- **Webhook client.** Once the 8000 ms signal has fired, the outcome is
  `timeout` whatever arrives after it; the signal also ends the reading of the
  answer; the URL handed to `fetch` is compared as a string.
- **Log sink.** An elapsed time outside 0..12000 ms is written without
  `elapsed_ms`; a negative time left skips the push and reports
  `pushWaitMs: 0`; a time left above 12000 ms is still bounded at 2000 ms;
  `upstream_status` is written on `delivery_failed` only and only when a
  status was observed (not `null`).
- **Start-up stop.** Shown in `submitter-config` (mode `unconfigured`) and at
  the composition root: a required setting missing or invalid at cold start
  gives 503 `delivery_unavailable` and the webhook is never called; the global
  `fetch` and `waitUntil` are the only doubles there.
- **Cold-start cost.** The composition-root tests import the module graph once
  in a `beforeAll`, outside every test, so the first test does not carry the
  one-time transform and load of `src/api/lead.ts` and its dependencies against
  the 0.5 s budget; each test still cold-starts a fresh instance
  (`vi.resetModules()`).
- **Field catalog.** D3 imports the nine names, the four catalogs and the
  email regex from the frontend's `field-catalog` unit, module
  `src/frontend/field-catalog.ts`; the schema tests hold the values literally,
  from the design's table, so they do not depend on that module.
- **Measurements.** No requirement the component meets is measured by the
  *unit* suite (REQ-0076, REQ-0178 security; REQ-0078, REQ-0079, REQ-0180
  integration): no measurement test.

### frontend

Tests and stubs in `src/frontend/`, one module per unit named after it.

- **Field catalog location.** The design places it in the component's
  folder, `src/frontend/field-catalog.ts`, plain data with no React or
  browser import, so token-issuer and lead-submitter import the same module.
- **Signatures.** Taken from the units' inputs and outputs. `fields`,
  `EMAIL_PATTERN` and `llenarCampoDeclaration` (field-catalog; a definition is
  `{key, kind, required, maxLength, options}`); `validateField(key, raw)` →
  `{valid, value}` or `{valid: false, reason}`; `initialJourneyState()` and
  `journeyReducer(state, event)`, with the `JourneyState`, `JourneyEvent` and
  `VisitorAction` shapes the stub declares; `resolveVoiceProposal(state,
  {id, campo, valor})`; `createLeadClient({fetch, timeoutSignal,
  now}).send(brief)` → `{outcome, clientWaitMs}`; `createFlowTelemetry({faroUrl,
  initializeFaro, randomUUID}).record(flow, phase, outcome?, attemptKey?)` and
  `TBO_EVENT_NAMES`; `createAudioIo(browser, onChunk)` with `openMicrophone`,
  `play`, `flush`, `stop`, and `createPcm16Chunker(onChunk)`;
  `connectLiveChannel({credential, signal, onEvent, createClient})` → a
  channel with `sendAudio`, `sendContext`, `sendToolResponse(id, result)`,
  `close`; `createVoiceSession({getState, dispatch, flushSync, fetch,
  openAudio, connect})` with `start(generation)`, `close(cause)`,
  `decide(choice)`; `nextSelectView(view, input, optionCount)` and
  `GlassSelect`; the screens `CaptureForm`, `CorrectionForm`, `BriefReview`
  (`{state, fields, onAction}`) and `VoiceControl` (`{state, onAction}`);
  `createCaptureController({createVoiceSession, leadClient, telemetry})` with
  `getState`, `subscribe`, `dispatch`, `act`, and `CaptureApp({controller})`.
- **Seams.** Doubles replace only what leaves the component or the unit: the
  fetch to `/api/voice-token` and `/api/lead`, lead-client's 9500 ms signal, the clock,
  Faro's `initializeFaro`, `crypto.randomUUID`, the browser's audio devices
  (getUserMedia, AudioContext, the AudioWorklet node), the GoogleGenAI client
  factory, react-dom's `flushSync`, and, for capture-app, voice-session,
  lead-client and flow-telemetry. field-catalog, field-validator,
  journey-reducer and voice-proposal-resolver run for real inside the units
  that call them. The 15000 ms start bound is a `setTimeout` on the global
  timer, faked with `vi.useFakeTimers`.
- **No DOM.** The stack has no DOM test environment, so the screens are
  presentational functions of their props, rendered with react-dom/server in a
  probe that also keeps their element tree, whose handlers are called
  directly. glass-select's keyboard and pointer rules are the pure
  `nextSelectView`. Markers the tests read: each input's `name` is its field
  key; the element holding a compact row's value carries `maxWidth: '55%'`
  and `textOverflow: 'ellipsis'`; the orb's wrapper carries `data-orb`
  (`listening`, `solving`); the mic button's `aria-label` contains
  "micrófono"; the recoverable voice error carries `data-voice-error`; the
  confirmation buttons carry `data-choice` (`accept`, `keep`); the result of
  the last attempt carries `data-outcome`; the correction button's text
  contains "corregir", the review button of correction-form "revis"; the busy
  message contains a form of "ocupado". The rest of the copy stays open (D17).
- **Journey reducer.** A closed voice generation is no longer current: its
  late events are dropped. At the top of the generation and attempt ranges
  (2^53 − 1) a new session or attempt is refused. Voice-applied values and
  their confirmations follow D2, D3, D5 and D6 as the design assumes them.
- **Validator.** The length limit applies to the trimmed value; a catalog
  value is compared exactly.
- **Lead client.** A status outside 100..599 is `failed`; only the named
  fields of a 400 `invalid_brief` that are catalog keys are kept. The signal
  is 9500 ms and the client wait 0..9500 ms: REQ-0144's 10 s is an end-to-end
  ceiling kept with a 500 ms margin (the architect's answer on pull request #32).
- **Voice session.** Generations outside 1..2^53 − 1 are refused before the
  microphone; the credential answer is classified as the design's table, any
  other status or body `http_error`; `voice-closed` is dispatched before
  `close()` returns; the session reports calls, answers, cancellations and
  the beginning of a close as voice events (`voice-tool-call`,
  `voice-tool-answered`, `voice-tool-cancelled`, `voice-closing`) for
  capture-app's telemetry.
- **Audio.** The worklet posts Float32Array frames at 16000 Hz mono;
  NotAllowedError and SecurityError are a denial, any other failure an
  unavailable microphone; PCM16 is `s < 0 ? s * 32768 : s * 32767`, clamped.
- **Live channel.** connect rejects on a failed handshake; a session that
  opens after its signal was aborted is closed at once.
- **Telemetry.** An outcome outside the closed set of codes is left out of
  the event, which is still sent. D14 (no automatic signal from the real
  2.14.0 SDK) needs the SDK and is left to integration. The
  `preguntas_proyecto` error `off_catalog` for a voice value (D13) is tested
  in capture-app and voice-session: `voice-tool-call` carries `field`, the
  call's `campo` when it is a string, and an error answer `invalid_value` to a
  call on the active question's field records that error in place of `end`.
- **Start-up stop.** The frontend reads no required variable; `VITE_FARO_URL`
  is optional, and its missing or invalid cases are tested in flow-telemetry
  without an `@env` marker.
- **Measurements.** No requirement the component meets is measured by the
  *unit* suite (REQ-0144, the REQ-016x..REQ-019x observability and reliability
  rows: integration; the privacy rows: security): no measurement test.
- **Dependencies.** The test files import `react` and `react-dom/server`,
  which `package.json` lists at 18.3.1, as the stack does.
- **Form.** The test files follow the stack's format check (Prettier,
  `printWidth` 120, single quotes): an assertion too long for one line keeps
  its checks and moves its parts into named locals.
- **Entry page (problem #39).** `src/frontend/entry-page.test.ts` runs the
  stack's declared build (`vite build`) through Vite's build API, in process,
  with the output kept in memory (`write: false`) rather than a temporary
  folder, and expects the built `index.html` to hold the element `id="root"`
  and a module script. `src/main.tsx` is replaced by a double that records the
  page asked for `/src/main.tsx`, so the test judges the entry page and the
  build, not the application graph, and stays near the 0.5 s unit budget. The
  built page's module script must load the chunk holding the double's code; its
  `src` is compared by its ending (`/<chunk file>`), whatever `base` the Vite
  config sets.
  `build` is imported statically from `vite`, which `package.json` declares at
  7.3.8 as the stack does, and the output is typed with Vite's own Rollup
  types.
- **Page and presentation (change request #44).** Eight new units, one module
  each in `src/frontend/`: `landing-page.tsx`, `site-navigation.tsx`,
  `narrative-panels.tsx`, `background-video.tsx`, `page-scroller.ts`,
  `advantages-section.tsx`, `faq-accordion.tsx`, `site-footer.tsx`; each has a
  test file named after it and a stub (the signature and a default return).
  `SectionId`, `NavAction` and `SECTION_IDS` live in `landing-page.tsx`, which
  the design names but does not place; the other units import the types from
  it. The design gives the new units no signatures beyond their inputs and
  outputs, so the tests settle minimal ones, each repeated in its test file's
  header and open to the architect:
  `createLandingPage({capture, telemetry, scroller, matchMedia, now})` →
  `{getState, subscribe, act, reportVideo}` and `LandingPage({controller})`;
  `createPageScroller({port})` over a narrow `ScrollPort` (the browser's
  scroll, wheel, touch, click, hash, focus, clock and frame functions) →
  `{attach, request, setReducedMotion, getProgress, subscribe, dispose}`;
  `narrativeLook(progress, still)` and `NarrativePanels({progress, still,
  onAction})`; `createVideoDriver({video, onOutcome})` over a narrow video
  element and `BackgroundVideo({still, look, onOutcome})`;
  `entranceTiming(index, still)`, `escapeAction(menuOpen, key)` and
  `SiteNavigation({menuOpen, still, onAction})`; `advantagesEntered(entered,
  share)`, `ENTRANCE_THRESHOLD`, `AdvantagesSection({still})`; `FAQ_ITEMS`,
  `nextOpenQuestion(open, pressed)` and `FaqAccordion({still})`;
  `SiteFooter({year, onAction})`. The new names that built units gain are
  `CaptureController.isBusy()`, the `still` prop of `CaptureApp` and
  `VoiceControl`, and the `presentacion` flow and its two outcome codes in
  `flow-telemetry`; a new test using them errors on the stub, a new test of a
  built unit may pass, and both are expected.
- **Ranges of the presentation, as the tests hold them.** Panel progress and
  every fade quantity are checked at their limits and just outside: a progress
  outside 0..1 and a navbar index outside 0..5 are refused with a
  `RangeError` (the design says "refused" and names no error), a pressed FAQ
  question outside 0..5 likewise; the rest points are 0, 0.475 and 1; the fade
  width is ±0.07 around 0.3 and 0.65 and nothing past 0.72; the gesture
  constants (12 px, 140 ms, 40 px, 80 ms, 20 px, 150 ms, 1100 ms) are tested at
  the value and one step on each side. A wheel gesture is one glide however
  long its inertia; exactly 140 ms after the last wheel event is not "more than
  140 ms".
- **No DOM, no effects.** The presentational units are rendered with
  react-dom/server through the same tree probe as the other screens, so effects
  never run: what an effect would do is a pure function the test calls
  (`nextOpenQuestion`, `advantagesEntered`, `narrativeLook`, `entranceTiming`,
  `escapeAction`), a driver over a fake element (`createVideoDriver`) or a
  controller (`createLandingPage`), and the scroller runs over a fake port with
  fake timers and a frame loop the test drives. Markers the tests read: a
  navbar link is an `<a href="#section">` with an `onClick`; the hamburger
  carries `data-nav="hamburger"`; the menu is `role="dialog"`; a panel carries
  `data-panel` and `data-visible`; the mist carries `data-mist`; the
  advantages section carries `data-entered`; the form and voice cards of the
  inquiry carry `data-card="form"` and `data-card="voice"`; the orb carries
  `data-orb-paused` under reduced motion. Tailwind classes are read where the
  design fixes a breakpoint or a size: `lg:` for 1024 px, `hidden`, `grid-cols`
  with `72fr` and `28fr`, `rounded-[28px]`, `backdrop-blur`, `hover:scale-`.
  The year of the footer is read from `now()` in the middle of a year, so the
  time zone does not matter.
- **Not unit-testable here.** The video file's size (3.6 MB at most) needs the
  file; the focus after moving to a section (D25, ADR-0018), real scroll
  physics, sticky layout, the pixel width of the breakpoints and the video's
  actual playback need a browser. They are left to the validation scenarios and
  to the software suite's page reads; no unit test claims them.
- **Open copy.** The wording of the accessible name of the mic button (D29) and
  of the recoverable notice stays open (D17); the tests read only the state
  lines, titles and texts the requirements fix.
- **Changed tests.** `flow-telemetry.test.ts` held "27 names" for the nine
  flows; the design now fixes 30 (`presentacion` added), so its two count
  checks and the list of flows changed their literals and a `presentacion`
  block was added. No test of the 27 earlier names, requirements or attributes
  was weakened. The other existing test files only gained tests.
- **Hidden panels take no press (review finding F1).** With no browser engine,
  `narrative-panels.test.ts` reads hit-testing from the rendered tree: the
  element carrying `data-panel` is the positioned full-screen panel and the
  three are siblings in DOM order. An element takes no pointer event when it
  or an ancestor is out of hit-testing (`invisible`, `hidden`, visibility
  hidden, display none, the `hidden` or `inert` attribute); otherwise the
  nearest of itself and its ancestors that sets pointer events
  (`pointer-events-none`/`-auto`, style `pointerEvents`) decides. A panel's
  stacking order is its z-index (style `zIndex`, `z-N`, `-z-N`, `z-[N]`,
  else 0), a later sibling painting over an earlier one of equal z-index.
  At 0, 0.475 and 1 no hidden panel painted over the shown one may hold an
  element taking pointer events, and at 0.475 and 1 the shown panel's arrow
  must take them. Either fix the review names passes: `pointer-events-none`
  or `invisible` on every hidden panel, or a z-index putting the shown panel
  on top.

## Assumptions of the integration tests

Settled by the assembler without asking (derive_integration_tests_plugin,
*Ask*); the reviewer agent judges each one. Each test file repeats the ones it
rests on in its header.

- **Folder and files.** Component and integration tests live in `it/`, one
  file per component (`<component>.component.test.ts`) and one per flow
  (`<flow>.flow.test.ts`). The shared world, `it/support/world.ts`, matches no
  `test_files` pattern. The unit suite runs `--dir src` and the integration
  suite `--dir it`, so neither picks up the other's files; `vitest.config.ts`
  sets no `include`, so Vitest's default pattern applies in both.
- **Checks.** `tsconfig.json`, `eslint.config.js` and `.prettierignore` include
  `it/`, so the stack's typecheck, lint and format checks cover the tests too.
  These are configuration files, not product code.
- **What runs before a step.** Nothing outside the process: every external
  actor is the double the architecture declares (see *infrastructure* above),
  so no network, database or deployed service is needed. Each test file
  cold-starts both functions once (fresh modules reading valid settings), in a
  `beforeAll`, which also pays the one-time load of the SDKs outside every test.
- **Where the doubles sit.** The fake Gemini token source, the fake lead
  webhook and the in-memory Loki answer behind the global `fetch` the functions
  and the @google/genai SDK call, so token-issuer's real SDK client, adapter and
  log sink run in front of them. The browser's `fetch` hands `/api/voice-token`
  and `/api/lead` to the default export of the composition roots in process; an
  aborted browser signal rejects the browser's wait, as a browser does, and the
  function never sees it.
- **The frontend's composition root.** `src/main.tsx` needs a DOM the stack's
  Node test environment has not, so `it/support/world.ts` wires the frontend
  exactly as main.tsx does — the same factories with the same arguments,
  `flushSync` of react-dom included — replacing only the browser objects: fetch,
  the audio devices, the GoogleGenAI client and `initializeFaro`.
- **Integration order.** The architecture allows any order of the two
  functions; they are integrated alone first, then the frontend alone with
  stubs, then the frontend joined to token-issuer (`token-request`), then to
  lead-submitter (`lead-request`), then the whole product. Each flow sits in the
  first step whose components its tests need: contacto and correo use voice for
  their INV-7 and INV-9, so they follow token-issuer's joining; mensaje-brief
  ends in a submission, so it runs with the whole product.
- **How events are captured.** Browser events: the in-memory telemetry sink
  stands at `initializeFaro`; it runs the frontend's own `beforeSend` on each
  item, as the Faro SDK's transport does, and keeps what passes, by name and
  attributes. Server events: the in-memory Loki keeps every pushed line, and
  the functions' standard output is captured; the after-response push is
  awaited through the Vercel request context's `waitUntil`. Each @sdoc test
  asserts every event of its requirement by its literal name, the requirement
  and the pairing of correlation ids, at Faro and, for REQ-0180 and REQ-0183,
  also at Loki with the id the function answered in `X-Correlation-Id`.
- **Failing receivers.** "Failing" is a receiver that fails at once (Faro's
  `pushEvent` throws; Loki's fetch rejects); "indefinitely pending" one that
  never answers (Faro's push and Loki's fetch never settle).
- **Measurements.** Each test file writes its own
  `reports/integration/measurements/<file>.json` (measurements.v1), in the
  threshold's unit; the suite's `measurements` glob collects them. The value is
  written before the threshold is asserted, so a failing value is still kept.
  - `== 100 %` (REQ-0166, -0169, -0172, -0175, -0180, -0183, -0185, -0187,
    -0188): the share of the expected events of the file's attempts — at least
    one ending in `end` and one in `error` — found with their name,
    requirement, outcome and correlation id. For REQ-0180 and REQ-0183 the
    share is the mean of the browser's and the function's events. The sample
    is the test's own attempts, not every acceptance criterion the
    requirement lists: those are the unit tests'.
  - `== 0 alteraciones` (REQ-0078, -0087, -0093, -0104, -0114, -0168, -0171,
    -0174, -0177, -0190): the same scenario runs with the receiver available,
    failing and indefinitely pending; each run whose observable result
    (journey state, network calls and statuses, voice resources, webhook calls;
    for the functions, the answer) differs from the available run, or that does
    not finish within 5 s, counts one.
  - `<= 10 s` (REQ-0079, REQ-0144): the wall-clock time from the request to
    the answer while the other end never answers, recorded unrounded at the
    resolution of `performance.now()` (a fraction of a millisecond), never
    rounded toward the threshold. REQ-0079 is measured on lead-submitter with a silent
    webhook; REQ-0144 on the frontend with a silent stub lead submitter.
- **Envio's branch A.** An invalid payload cannot come from the real frontend,
  which validates with the same field-catalog before sending, so the branch is
  shown in halves by the component tests: lead-submitter refusing a bypassing
  client's payload, and the frontend keeping the brief on a 400.
- **D4 and D10.** The fake token source verifies what the SDK sends (`POST
  /v1beta/auth_tokens`, `uses: 1`) and that its 5000 ms timeout ends as
  `provider_timeout`; the frontend opens Live with `apiVersion: 'v1beta'`.
  Whether the real Google server accepts v1beta for both stays open: no test
  reaches the network.
- **Test data, not expectations.** The Gemini key, the webhook secret, the Loki
  credentials, the credential windows (60 s and 1800 s), the brief and the
  scripted voice values are test data nobody gave; no expected value rests on
  them beyond what they are.
- **Time budget.** The framework's default, 300 s for the suite; the longest
  tests wait for real timers once each (8 s, 9.5 s and 5 s, in different files
  that run in parallel).

## Assumptions of the software tests

Settled by the bridge tester without asking (create_software_tests_plugin);
the reviewer agent judges each one. Each test file repeats the ones it rests on
in its header.

- **Folder and files.** Software-level tests live in `st/software/<requirement
  file>/REQ-XXXX.test.ts`, end-to-end tests in `st/e2e/REQ-XXXX.test.ts` and
  security measurements in `st/security/REQ-XXXX.test.ts`, one file per
  requirement. `st/support/product.ts` matches no suite's files.
- **No browser runner.** The stack lists Playwright 1.65.0, but
  `@playwright/test` is not installed and no dependency may be added, so all
  three suites run on Vitest in the Node environment: what the visitor sees is
  the page `CaptureApp` renders (renderToStaticMarkup) and what the visitor does
  goes through the capture controller, as the screens' `onAction` does. Real
  DOM behaviour (focus, layout, the native keyboard) is not exercised.
- **Selector keyboard.** With no DOM, the keyboard rules of the option
  selector (REQ-0047, REQ-0048, REQ-0051, REQ-0056) are driven through the
  selector's exported `nextSelectView`, and the chosen code is then given to
  the controller as the screen would (`operateSelector`). Those tests check
  the unit rule, not the selector the page renders: the exception to "from
  outside" the technique names.
- **The page's own selector.** The options each question offers and their
  order (REQ-0052) and the reset of the highlight on the next question
  (REQ-0056) are read from the page's own selector: `livePage` evaluates the
  page's component tree (`CaptureApp` over the world's controller, as
  `src/main.tsx` mounts it) with a minimal hooks dispatcher in place of
  react-dom; a component keeps its state while its type and key stay at the
  same place, as React does, and effects do not run. A test calls the
  handlers the page renders (the trigger's click, its keys, the skip button)
  and renders again. Real DOM focus, layout and the native keyboard are not
  exercised. The order REQ-0052 lists each catalog in is taken as the order
  the selector shows.
- **State read through the controller.** Where the page cannot show a fact
  (the pending attempt, the voice generation, a pending conflict), the test
  reads the journey state the controller exposes, never a unit.
- **Invalid payloads.** The real frontend validates with the same catalog
  before sending, so a 4xx of lead-submitter is produced by rewriting the
  brief's email to `ana@example` in transit, as a client that skips the
  browser's validation would send it (`openTampered`); direct POSTs to
  `/api/lead` stand for such a client too.
- **Silent ends.** A server that never answers, or an answer that never comes
  back, is the browser's network holding the request (`openSilentLead`,
  `openSilentIssuer`); the client's own bounds (9.5 s for the lead, the SDK's
  for the token) run in real time.
- **Held Live setup.** A Live session "still configuring" is one whose
  `setupComplete` the scripted Gemini Live holds until the test releases it
  (`holdSetup`).
- **Gemini's messages.** Tool calls, audio, GoAway and dropped sockets are
  scripted with their wire shape; what Gemini decides to say is not under
  test. "The assistant proposes sending" is a call to a function other than
  `llenar_campo`.
- **Wording.** What the visitor is told is read on the page. A claim of final
  storage would use words such as "completado", "guardado", "almacenado" or
  "registrado"; a claim that the request was not received, words such as "no
  se recibió", "no se envió", "cancel"; a claim of a freed quota, "disponible",
  "libre", "liberad". The wording itself stays open (frontend design D17).
- **Leak count.** The security metric counts one leak per (telemetry item,
  protected value) pair where the item carries the value: the decoy brief and
  its catalog codes, the world's email, the decoy credentials, the issued
  ephemeral credentials and the audio both ways, each also URL-encoded. A
  value of 8 characters or more is found inside any string of the item; a
  shorter one (a catalog code) only as a whole string. A Faro item is the
  event with the metadata it carried; a log item is a line Loki received or a
  function wrote to standard output. Values the visitor or the voice typed
  wrongly in a case are added to that case's protected values. Each file
  writes its running total after every case.
- **Observability definitions.** Each watched_by entry ("Comprobación de
  integración ...") becomes, in operation, a Grafana Loki ruler rule group in
  `observability/REQ-XXXX.rules.yaml`: an alert on an attempt whose start has
  no end or error (by correlation_id), and one on an event lacking its
  requirement or correlation_id. Faro events are assumed stored in Loki under
  `{app_name="tbo-capture", kind="event"}` as logfmt with `event_name` and
  `event_data_<attribute>`; the functions' lines under `{service="tbo-capture",
  component=...}` as JSON. The 30 m window, the 10 m offset, `for: 0m` and
  severity warning are the bridge tester's; an attempt straddling the window
  edge or abandoned by the visitor can raise a false alert.
- **Test data, not expectations.** The brief, the decoy values, the keys and
  the credential windows (300 s and 900 s in REQ-0086) are test data nobody
  gave; no expected value rests on them beyond what they are.
- **Long waits.** A wait that only has to be long (the brief left open
  60 s, REQ-0001; 60 s after a 202, REQ-0075; 60 s after a failed attempt,
  REQ-0143) runs on fake timers (`fastForward`), which drive every timer and
  clock of the page and the functions. The lead client's 9.5 s bound is an
  `AbortSignal.timeout`, on Node's own timers that fake timers do not reach,
  so once an attempt exists its first 9.6 s pass in real time.
- **Just under the bound.** A reply "just under 10 s" (REQ-0023, REQ-0073) is
  one the browser's network holds until 9000 ms after the confirmation, 500 ms
  inside the client's 9.5 s bound, in real time. For a retry (REQ-0082, "9.9 s
  after the retry") it is held until 9000 ms after the retry, the first
  attempt having failed with a 500 the browser's network answers. A reply at
  9.9 s would land after the 9.5 s bound; whether the criteria's "10 s" is the
  client's own wait or the end-to-end ceiling is the person's to decide (raised
  by the reviewer on PR #34), and these values follow the 9.5 s bound until
  then.
- **Past the bound.** A reply "at 10.1 s, after the timeout" (REQ-0023) is the
  request handed on to the real lead-submitter, its answer held by the
  browser's network until 10100 ms after the confirmation, with no new attempt;
  the page is read once that answer has arrived.
- **Receiver doubles.** The webhook's 2xx boundary is tried with 299 and 300,
  its 5xx with 503 and 599, all with no body; an unreachable webhook is its
  connection refused (a `TypeError` from fetch); another configured receiver
  is a cold start with another `LEAD_WEBHOOK_URL` of the same shape; a port
  left without its adapter is a cold start with no `LEAD_WEBHOOK_URL`, seen
  as lead-submitter answering 503 `delivery_unavailable` without calling the
  webhook (its cold-start log line goes through pino straight to the
  process's standard output, which the world does not capture). A 499 or a 422 at
  the browser is the browser's network answering it, with no body (the real
  lead-submitter answers an invalid brief with 400). An unreachable token
  provider is the fake token source never answering (the SDK's 5 s timeout).
- **Microphone.** A dismissed permission prompt is getUserMedia rejecting
  with a `NotAllowedError` "Permission dismissed".
- **Technical failure in capture.** The voice channel dropping (code 1011);
  its error event is selected by name, `tbo.voz_cierre.error`.
- **Email row layout.** Whether an email fits in 55 % of the row, and so
  whether the ellipsis is drawn, is the browser's layout and cannot be
  measured without one. REQ-0044's tests read the markup: every email, short
  or long, is written whole into a value box limited to 55 % that hides its
  overflow without wrapping and marks it with an ellipsis; the product never
  cuts the text itself.
- **The macro view (REQ-0121).** "Se consulta esta vista macro" is read as
  behaviour only: the journey, run, makes no attempt beyond its subflows'.
  Whether the overview diagram draws extra attempts is a property of the
  documentation, not of the software, and no software test checks it.
- **Time budget.** The framework's default, 600 s for the software suite;
  the longest tests wait for real timers (9.5 s,
  9.6 s, 9 s, 8 s and 5 s) in files that run in parallel, and the 60 s waits
  pass on fake timers.

## Assumptions of the validation scenarios

Stage 11 (VAL.1). Written from the wishes, the approved diagrams and the
architecture's outside interfaces only, and from the person's answers to the
validation round: proof of delivery is the row in the staging test sheet plus
the confirmation the visitor sees; the written path is automated in a browser,
voice and the wishes a person judges are guided demos; staging is a Vercel
Preview with its own test webhook and test sheet, the real Gemini key and the
real Grafana; the architect runs the demos and accepts on TBO's behalf; W-16 is
checked by a person in Grafana.

- **Addresses.** The suite reaches the product only at `TBO_STAGING_URL`, and
  every automated scenario fails at once, saying so, when it is unset. The
  scenarios that look for a row read the staging test sheet as CSV at
  `TBO_STAGING_SHEET_CSV_URL`: assumption, the test sheet holds only test data
  and is shared for reading by link, so its CSV export needs no account.
- **Reachable Preview.** Assumption: the staging Preview answers without
  Vercel Authentication; a protected Preview needs its bypass added to the
  suite before the run.
- **The page's words.** The scenarios find the page by the words the wishes and
  diagrams give (DATOS DE CONTACTO, Continuar, Requerido, Email inválido, TU
  BRIEF, ENVIAR SOLICITUD, Sin especificar, ¿Algo más que quieras contarnos?).
  Where they give none - the contact inputs' labels, the microphone button, the
  way back to capture, the acceptance text - the pattern in
  `validation/scenarios/support/visitor.ts` is an assumption, kept in that one
  helper. The suite has not yet run against a deployment.
- **Answers in the sheet.** A row holds an answer when it shows its catalog
  code or the label the visitor chose; which of the two the receiver writes is
  not given.
- **Simulated faults.** Network faults, a silent server, a refused microphone
  and a cut voice connection are simulated in the visitor's browser (Playwright
  routes and an init script), never in the product. The voice-connection cut
  still asks staging for one real credential.
- **W-17, W-18, W-19.** The customer gave no observation for these constraints;
  their demos' criteria are the crew's reading, to be accepted by the
  architect.
- **The landing (W-23 to W-28, change request 44).** Written from the wishes'
  precisions for the landing and the presentacion, voz-inicio and tbo-capture
  diagrams, without a validation round: the customer gave no observation of
  their own, so the split between automated scenarios and guided demos and the
  criteria of the W-25 and W-28 demos are the crew's reading, to be accepted by
  the architect. The automated scenarios find the landing by the section
  addresses (#inicio, #captura, #ventajas, #preguntas), the panels' and the
  voice panel's words and the two GitHub addresses the wishes give; where they
  give none - each narrative panel being a section, the menu button's name,
  the accordion's open state (aria-expanded), the voice panel as the smallest
  block holding the microphone and its state - the pattern is an assumption,
  kept in `validation/scenarios/support/visitor.ts`. "No animation" is what the
  browser reports (no running animation or transition, the video paused); an
  orb drawn frame by frame by a script is left to the W-27 demo. A reply-time
  promise or an unmeasured figure is matched by a few patterns; the W-25 demo
  reads every text. The client's video is assumed to be served by the product
  itself, from its own address.
- **Runner.** Playwright 1.65.0, the stack's browser test_runner, configured by
  `playwright.config.ts` at the product root, which writes the JUnit report and
  makes each test's classname its scenario's repository path. Its Chromium is
  installed on the machine that runs the release validation.
