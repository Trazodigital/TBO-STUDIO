# Intent brief del approver_bot — TBO Studio

Este documento resume qué busca el dueño del producto (`MFei8ht`, para el cliente **TBO**) para que `aspice-approver-bot` proponga o tome decisiones rutinarias con el mismo criterio. Está redactado a partir de `docs/wishes.md` (W-01 a W-22) y los ADRs `0001` a `0017`.

Regla de cambio: quien proponga un cambio de este documento pide la aprobación de una persona en su PR, aunque el PR no toque nada más. Los gates todavía no lo comprueban (FB-19 en `FRAMEWORK_FEEDBACK.md`).

```yaml approver_bot_intent_brief
purpose: >-
  TBO Studio es la landing de captación y precalificación comercial para TBO:
  convierte el primer contacto de un visitante en una solicitud de proyecto
  estructurada (por formulario manual o asistencia de voz opcional), validada
  por el backend y enviada al webhook configurado para seguimiento comercial,
  sin almacenamiento propio ni funciones comerciales extra.
priorities:
  - >-
    El formulario manual siempre funciona y nunca pierde los datos del visitante
    por encima de la asistencia de voz o la estética: si la voz falla o se corta
    a mitad de sesión (W-05, W-09, W-14, W-20), el visitante conserva todo lo
    capturado y puede corregir y enviar manualmente.
  - >-
    Control explícito del visitante sobre el envío y la privacidad por encima de
    la automatización: el asistente de voz nunca activa el micrófono ni envía la
    solicitud por sí solo (W-07, W-10, W-11, W-21); el visitante revisa el
    resumen y decide cuándo enviar, con un solo envío en curso a la vez.
  - >-
    Validación estricta, entrega real verificada y privacidad en observabilidad
    por encima de respuestas optimistas: el backend valida el nombre
    obligatorio, el correo, los catálogos y el límite de 32768 bytes del cuerpo
    (W-12, ADR-0012), mientras que el formulario limita la longitud de cada
    campo de texto, escrito o por voz (ADR-0016); el backend neutraliza
    inyección de fórmulas (ADR-0007), envía el secreto compartido y exige una
    respuesta 2xx real del webhook (ADR-0005, ADR-0013), y la telemetría nunca
    incluye datos personales: en Faro, tampoco la dirección de la página (W-16,
    ADR-0017); en Loki, ni datos personales ni secretos en los eventos de
    entrega (REQ-0076, REQ-0178) y de inicio de voz (REQ-0181).
  - >-
    Simplicidad y alcance acotado sin almacenamiento propio por encima de
    agregar funcionalidades: el producto solo capta y precalifica solicitudes
    (W-17, W-18). Por ejemplo, una puntuación automática de leads, un CRM propio
    o cotizaciones automáticas quedan fuera aunque ayuden al equipo comercial
    (W-17); cualquier ampliación visual o funcional fuera de los deseos
    aprobados entra vía change request.
red_lines:
  - >-
    Exponer datos personales de visitantes (nombre, correo, teléfono, empresa,
    mensaje) o secretos/llaves en logs, eventos de Faro/Loki o respuestas al
    navegador (W-16, ADR-0013, ADR-0017).
  - >-
    Enviar una solicitud automáticamente sin confirmación explícita del
    visitante, o activar la voz sin acción voluntaria del usuario (W-07, W-10,
    W-21).
  - >-
    Mostrar confirmación de envío exitoso cuando el webhook no aceptó realmente
    la solicitud (incluyendo 2xx con text/html o error JSON, ADR-0005) o
    prometer seguimiento comercial completado (W-13).
  - >-
    Agregar bases de datos propias, cuentas de usuario o funciones fuera de
    captación y precalificación sin un change request aprobado (W-05, W-17,
    W-18).
  - >-
    Debilitar pruebas, saltar los análisis de seguridad (gitleaks y osv-scanner,
    filas secrets_scanner y dependencies_scanner de
    docs/architecture/stack.yaml), o quitar límites de timeout, tamaño de
    payload o neutralización de fórmulas (ADR-0006, ADR-0007, ADR-0008,
    ADR-0012, ADR-0015).
ask_me:
  - >-
    Cualquier cambio de arquitectura, stack, contratos entre componentes o
    archivos de configuración del framework (qf.yaml, .gitmodules,
    approver_bot_config.yaml, este intent brief).
  - >-
    Change requests de diseño visual o UX (por ejemplo adaptar la landing al
    prototipo Leadwebsite), nuevos deseos de negocio o cambios de alcance.
  - >-
    Autorización de pruebas o despliegues contra servicios reales con llaves
    (Gemini Live real, webhook comercial real, Vercel CLI/deploy) y cualquier
    release o notificación formal al cliente TBO.
  - >-
    Cualquier ajuste de modos permitidos del approver_bot (por ejemplo pasar de
    bot_proposes_person_decides a bot_decides_routine o bot_decides_all).
```
