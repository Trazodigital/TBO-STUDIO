# Demostración guiada — la estética Silk Veil Liquid Glass del prototipo

@wish[W-28] Conservar la estética Silk Veil Liquid Glass del prototipo con el video del cliente y fuentes del sistema, sin recursos visuales de terceros.

- **Técnica:** demostración guiada (que los recursos sean propios, que no se descarguen fuentes, que la página siga completa sin video y la distribución de la consulta los comprueba la prueba automática del mismo deseo).
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** la versión desplegada en staging y el prototipo Leadwebsite (S3) abiertos lado a lado en el mismo navegador de escritorio, con el mismo tamaño de ventana; después, una ventana de menos de 1024 px de ancho.
- **Antes de empezar:** las pruebas automáticas pasaron.

> **Supuesto:** el cliente dio la referencia, el prototipo, pero no el grado de parecido que le convence; el criterio de abajo es la lectura de la tripulación de validación y queda sujeto a la aceptación del arquitecto.

## Pasos

1. Recorrer las dos páginas a la vez, de los paneles narrativos al footer, pasando de un panel a otro con la rueda.
2. Comparar el video de fondo, la viñeta oscura, los colores del texto y de los acentos, las tarjetas de cristal del formulario, del panel de voz y de las ventajas, y la tipografía.
3. Con una ventana de 1024 px o más, mirar el reparto de la sección de consulta; después estrechar la ventana por debajo de 1024 px.
4. Bloquear el video en las herramientas del navegador (o desactivar la red para el archivo del video) y recargar la página de staging.

## Qué debe ver

- El mismo aire Silk Veil Liquid Glass del prototipo: el video del cliente en bucle, sin sonido y lento detrás de toda la página, la viñeta oscura, el texto claro, los acentos verde azulado, cian, azul y verde, y las tarjetas de cristal translúcido con desenfoque y esquinas redondeadas.
- El fundido de niebla entre paneles, como en el prototipo.
- Texto en fuentes del sistema (Helvetica Neue, Helvetica, Arial).
- Desde 1024 px, el formulario «Inicia una consulta» ocupa unas tres cuartas partes a la izquierda y el panel de voz el resto a la derecha; por debajo, el formulario arriba y el panel de voz debajo.
- Sin el video, un fondo azul muy oscuro (#0D1722) y todo el contenido disponible.
- Donde esta versión difiere del prototipo, la diferencia es una de las que pide la solicitud de cambio 44.

**Pasa** si el arquitecto reconoce la estética del prototipo en toda la página y las únicas diferencias son las acordadas.
