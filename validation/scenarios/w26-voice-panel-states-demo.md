# Demostración guiada — el panel de voz en cada estado

@wish[W-26] Reconocer el estado de la voz en un panel limpio, con el orbe, su estado y el micrófono.

- **Técnica:** demostración guiada (el reposo, Conectando, el aviso tras un fallo y TU BRIEF los comprueba también la prueba automática del mismo deseo, sin voz real).
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con la clave real del asistente de voz, el receptor y la hoja de pruebas de staging; un navegador de escritorio con micrófono.
- **Antes de empezar:** las pruebas automáticas pasaron.

## Pasos

1. Abrir la página de staging y bajar a la sección de consulta. Mirar el panel de voz.
2. Pulsar el micrófono y aceptar el permiso; mirar el panel mientras conecta y cuando escucha.
3. Escribir a mano la empresa y después pedir por voz otra empresa, para que aparezca la confirmación de una propuesta. Contestarla.
4. Desconectar la red del equipo unos segundos para provocar un fallo de voz; volver a conectarla y esperar un minuto sin tocar el micrófono.
5. Completar la consulta a mano, pasar a TU BRIEF, enviarla y esperar la solicitud aceptada; mirar el panel en cada paso.

## Qué debe ver

- En reposo, sólo el orbe quieto, MODO REPOSO ACTIVO y el botón de micrófono: sin encabezado, sin la píldora «Gemini Live» y sin cuadro de texto.
- Conectando aparece sólo mientras la voz se inicia; con la sesión lista, el orbe escuchando, ESCUCHANDO VOZ ACTIVA y el botón.
- La confirmación de la propuesta aparece en el panel sólo mientras espera la respuesta, y desaparece al contestarla.
- Tras el fallo, un aviso acompaña al orbe en reposo y sigue ahí hasta la siguiente pulsación del micrófono.
- En TU BRIEF, durante el envío y con la solicitud aceptada, el panel conserva el mismo aspecto limpio con el orbe en reposo y sin botón de micrófono.

**Pasa** si en cada paso el arquitecto, como visitante, sabe de un vistazo en qué estado está la voz y el panel no muestra nada más.
