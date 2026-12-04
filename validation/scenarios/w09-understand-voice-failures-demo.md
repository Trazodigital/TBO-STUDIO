# Demostración guiada — entender los fallos de voz y continuar

@wish[W-09] Entender los fallos de voz y poder continuar de forma controlada.

- **Técnica:** demostración guiada.
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con la clave real del asistente de voz.
- **Antes de empezar:** las pruebas automáticas pasaron.

## Pasos

1. Bloquear el micrófono en los ajustes del navegador y pulsar el micrófono de la página.
2. Desbloquearlo, activar la voz, dictar un dato y, con la sesión abierta, desconectar la red del equipo diez segundos.
3. Volver a conectar la red y esperar un minuto sin tocar nada.
4. Pulsar de nuevo el micrófono.

## Qué debe ver

- En cada fallo, un aviso que una persona sin conocimientos técnicos entiende, que no culpa al visitante y que le dice que puede seguir escribiendo.
- Tras el corte, el orbe queda en reposo y la página **no** intenta reconectarse sola.
- Lo dictado antes del corte sigue en el formulario.
- La nueva pulsación vuelve a abrir la voz.

**Pasa** si el arquitecto, poniéndose en el lugar de un visitante, entiende cada aviso y sabe cómo seguir.
