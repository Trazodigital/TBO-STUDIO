# Demostración guiada — voz voluntaria, segura y privada

@wish[W-07] Activar voluntariamente la asistencia de voz de forma segura y privada.

- **Técnica:** demostración guiada.
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con la clave real del asistente de voz y Grafana real.
- **Antes de empezar:** las pruebas automáticas pasaron; las herramientas de desarrollo del navegador abiertas en la pestaña Red.

## Pasos

1. Abrir la página y esperar diez segundos sin tocar nada.
2. Pulsar el micrófono y, ante la pregunta del navegador, aceptar.
3. Dictar un dato y apagar el micrófono.
4. Revisar en la pestaña Red qué se pidió al servidor propio y qué viajó al asistente.

## Qué debe ver

- Antes de pulsar el micrófono no se pide permiso, no suena nada ni se abre ninguna conexión de voz.
- El navegador pide permiso de micrófono antes de que la página pida credencial alguna.
- La respuesta de `/api/voice-token` contiene una credencial temporal, nunca la clave permanente del asistente.
- Al apagar, el indicador del micrófono del navegador se apaga y el orbe queda en reposo.

**Pasa** si la voz sólo empieza por decisión del visitante y ninguna clave permanente llega al navegador.
