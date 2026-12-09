# Demostración guiada — la página quieta con movimiento reducido

@wish[W-27] Usar la página completa sin animaciones cuando pido movimiento reducido.

- **Técnica:** demostración guiada (la prueba automática del mismo deseo comprueba lo que el navegador informa; aquí se mira lo que ve una persona con la preferencia real del sistema).
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con la clave real del asistente de voz; un navegador de escritorio con micrófono en un sistema cuya preferencia «reducir movimiento» (o «mostrar animaciones», según el sistema) se puede cambiar en sus ajustes.
- **Antes de empezar:** las pruebas automáticas pasaron; la preferencia del sistema desactivada.

## Pasos

1. Abrir la página de staging y escribir el nombre en la consulta.
2. Con la página abierta, activar en los ajustes del sistema la preferencia de reducir movimiento y volver al navegador.
3. Recorrer la página entera: los tres paneles con la rueda o el teclado, la consulta, las ventajas, las preguntas y el footer; abrir y cerrar el menú; pulsar un enlace de la navbar.
4. Pulsar el micrófono, dejar que la voz escuche y apagarla.
5. Recargar la página con la preferencia todavía activa y recorrerla de nuevo.

## Qué debe ver

- El video queda en pausa; no hay destello de niebla, desenfoque, zoom, desplazamiento animado ni entradas animadas en ninguna parte.
- El orbe queda quieto en todos los estados, también al pasar el puntero, y el panel de voz sigue diciendo en qué estado está la voz.
- El nombre escrito antes de cambiar la preferencia sigue en la consulta.
- Todo el contenido se lee y se alcanza igual que sin la preferencia.

**Pasa** si, con la preferencia activa, el arquitecto no ve nada moverse por sí solo y puede usar la página completa.
