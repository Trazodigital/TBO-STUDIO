# presentacion

Requisitos de la landing (solicitud de cambio 44). Las marcas de término del glosario no forman parte de los textos literales ni de los destinos: `#_captura_` es `#captura`.

<!-- Apertura, video y narrativa -->

## REQ-0212

```yaml requirement
uid: REQ-0212
level: software
kind: functional
criticality: high
statement: El _visitante_ llega a la _sección de consulta_ desde la _presentación de TBO_ por el medio que elija.
acceptance_criteria:
- case: happy
  given: página abierta en el primer _panel narrativo_
  when: baja con el scroll
  then: llega a la _sección de consulta_
- case: edge
  given: página abierta en el primer _panel narrativo_
  when: usa únicamente el teclado
  then: llega a la _sección de consulta_ y puede escribir en su primer campo
- case: error
  given: página abierta y video de fondo sin cargar
  when: baja con el scroll
  then: llega a la _sección de consulta_
feasibility: Viable con scroll, enlaces internos y orden de foco nativos.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#visitor
refines: REQ-0208
```

## REQ-0213

```yaml requirement
uid: REQ-0213
level: software
kind: functional
criticality: medium
statement: La página abre en el primer _panel narrativo_ con la navbar arriba.
acceptance_criteria:
- case: happy
  given: dirección del sitio sin sección
  when: se abre la página
  then: muestra el primer _panel narrativo_ con la navbar arriba
- case: edge
  given: dirección del sitio sin sección
  when: el video de fondo aún no ha cargado
  then: 'el primer _panel narrativo_ y la navbar ya se muestran sobre el fondo #0D1722'
feasibility: Viable sin esperar al video.
size: S
environment:
- element: navegador del visitante
  impact: descarga y reproducción de un video propio de 3.6 MB, sujeta a la política de reproducción automática
derived_from: presentacion#frontend
refines: REQ-0208
```

## REQ-0214

```yaml requirement
uid: REQ-0214
level: software
kind: functional
criticality: medium
statement: La página presenta sus partes en el orden aprobado.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se recorre de arriba abajo
  then: aparecen navbar, tres paneles narrativos, _sección de consulta_, ventajas, preguntas frecuentes y footer, en ese orden
- case: edge
  given: página abierta en una ventana de menos de 1024 px
  when: se recorre de arriba abajo
  then: el orden es el mismo
feasibility: Viable con el orden del documento.
size: S
environment: none
derived_from: presentacion#INV-1
refines: REQ-0208
```

## REQ-0215

```yaml requirement
uid: REQ-0215
level: software
kind: functional
criticality: medium
statement: Cada _panel narrativo_ muestra su texto aprobado.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se muestra el primer _panel narrativo_
  then: dice TBO STUDIO y _Captura_ leads en tiempo real
- case: happy
  given: primer _panel narrativo_ visible
  when: se avanza un panel
  then: dice ESTA WEB AHORA ESCUCHA.
- case: happy
  given: segundo _panel narrativo_ visible
  when: se avanza un panel
  then: dice LA VOZ DEL FUTURO, TRABAJANDO HOY.
feasibility: Viable con textos fijos.
size: S
environment: none
derived_from: presentacion#INV-1
refines: REQ-0208
```

## REQ-0216

```yaml requirement
uid: REQ-0216
level: software
kind: functional
criticality: low
statement: El video de fondo se reproduce en bucle, sin sonido y a velocidad 0.34 detrás de toda la página.
acceptance_criteria:
- case: happy
  given: navegador que permite reproducir el video
  when: se abre la página
  then: el video se reproduce sin sonido a velocidad 0.34
- case: edge
  given: video en reproducción
  when: llega a su final
  then: vuelve a empezar a velocidad 0.34
- case: edge
  given: video en reproducción
  when: se recorre la página hasta el footer
  then: el video sigue detrás del contenido
feasibility: Viable con el video propio del cliente, de 10 s.
size: S
environment:
- element: navegador del visitante
  impact: descarga y reproducción de un video propio de 3.6 MB, sujeta a la política de reproducción automática
derived_from: presentacion#INV-2
refines: REQ-0208
```

## REQ-0217

```yaml requirement
uid: REQ-0217
level: software
kind: functional
criticality: high
statement: 'Sin video de fondo, la página conserva todo su contenido sobre el fondo #0D1722.'
acceptance_criteria:
- case: happy
  given: video que no carga
  when: se abre la página
  then: 'el fondo es #0D1722 y todos los textos, enlaces y campos siguen disponibles'
- case: error
  given: navegador que impide reproducir el video
  when: se abre la página
  then: 'el fondo es #0D1722 y todos los textos, enlaces y campos siguen disponibles'
feasibility: Viable si el contenido no depende del estado del video.
size: S
environment:
- element: navegador del visitante
  impact: descarga y reproducción de un video propio de 3.6 MB, sujeta a la política de reproducción automática
derived_from: presentacion#INV-2
refines: REQ-0209
```

## REQ-0218

```yaml requirement
uid: REQ-0218
level: software
kind: functional
criticality: low
statement: El paso entre un _panel narrativo_ y el contiguo muestra el _fundido_.
acceptance_criteria:
- case: happy
  given: primer _panel narrativo_ visible
  when: se avanza al segundo
  then: el _fundido_ ocurre mientras un texto se desvanece y aparece el otro, y termina con el video nítido
- case: edge
  given: tercer _panel narrativo_ visible
  when: se retrocede al segundo
  then: ocurre el mismo _fundido_ y termina con el video nítido
- case: edge
  given: tercer _panel narrativo_ visible
  when: se baja a la _sección de consulta_
  then: no hay _fundido_
feasibility: Viable con los efectos del prototipo; la transición dura allí 1.1 s.
size: M
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-3
refines: REQ-0208
```

## REQ-0219

```yaml requirement
uid: REQ-0219
level: software
kind: functional
criticality: medium
statement: Un gesto de rueda o un deslizamiento en un _panel narrativo_ cambia un solo panel.
acceptance_criteria:
- case: happy
  given: primer _panel narrativo_ visible
  when: se hace un gesto de rueda o un deslizamiento hacia abajo
  then: queda centrado el segundo
- case: happy
  given: tercer _panel narrativo_ visible
  when: se hace un gesto de rueda o un deslizamiento hacia arriba
  then: queda centrado el segundo
- case: edge
  given: primer _panel narrativo_ visible
  when: un solo gesto de trackpad sigue enviando movimiento por inercia
  then: queda centrado el segundo, no el tercero
- case: edge
  given: tercer _panel narrativo_ visible
  when: se hace un gesto hacia abajo
  then: la página baja hacia la _sección de consulta_ con scroll nativo y, al detenerse, se aplica el _centrado automático_
feasibility: Viable con los umbrales de gesto del prototipo.
size: M
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-4
refines: REQ-0208
```

## REQ-0220

```yaml requirement
uid: REQ-0220
level: software
kind: functional
criticality: high
statement: Fuera de los paneles narrativos, la página no intercepta el scroll nativo.
acceptance_criteria:
- case: happy
  given: ventajas visible
  when: se usa la rueda o se desliza
  then: la página se desplaza lo que pide el gesto
- case: edge
  given: lista de opciones abierta o mensaje más largo que su campo
  when: se usa la rueda o se desliza sobre ese control
  then: se desplaza el contenido del control
- case: error
  given: _sección de consulta_ más alta que la ventana
  when: se usa la rueda o se desliza
  then: ningún gesto se descarta ni salta a otra sección
feasibility: Viable si la captura de gestos se limita a los tres paneles.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-4
refines: REQ-0209
```

## REQ-0221

```yaml requirement
uid: REQ-0221
level: software
kind: functional
criticality: medium
statement: El teclado y la barra de desplazamiento permiten recorrer la página completa.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se avanza con las teclas de desplazamiento
  then: se llega hasta el footer pasando por todas las secciones
- case: edge
  given: página abierta
  when: se arrastra la barra de desplazamiento hasta el final
  then: se muestra el footer
feasibility: Viable con el desplazamiento nativo.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-4
refines: REQ-0208
```

## REQ-0222

```yaml requirement
uid: REQ-0222
level: software
kind: functional
criticality: medium
statement: El único botón del segundo y del tercer _panel narrativo_ es la flecha circular hacia abajo.
acceptance_criteria:
- case: happy
  given: segundo o tercer _panel narrativo_ visible
  when: se miran sus controles
  then: hay un solo botón, circular, con flecha hacia abajo, abajo a la derecha
- case: edge
  given: primer _panel narrativo_ visible
  when: se miran sus controles
  then: no hay ningún botón en el panel
feasibility: Viable; se aparta del prototipo por decisión del cliente.
size: S
environment: none
derived_from: presentacion#INV-5
refines: REQ-0208
```

## REQ-0223

```yaml requirement
uid: REQ-0223
level: software
kind: functional
criticality: medium
statement: La flecha de un _panel narrativo_ lleva a la _sección de consulta_.
acceptance_criteria:
- case: happy
  given: tercer _panel narrativo_ visible
  when: se pulsa su flecha
  then: la página se desplaza a la _sección de consulta_
- case: edge
  given: segundo _panel narrativo_ visible
  when: se pulsa su flecha
  then: la página se desplaza a la _sección de consulta_ sin detenerse en el tercero
feasibility: Viable con un destino interno.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-5
refines: REQ-0208
```

<!-- Centrado de las secciones -->

## REQ-0224

```yaml requirement
uid: REQ-0224
level: software
kind: functional
criticality: medium
statement: El _centrado automático_ acomoda cada sección que cabe en la ventana.
acceptance_criteria:
- case: happy
  given: ventajas cabe en la ventana y no hay _interacción con la consulta_ ni _movimiento reducido_
  when: el _visitante_ baja y se detiene con ventajas ocupando más espacio en la ventana que cualquier otra sección
  then: la página se desplaza suavemente hasta centrarla
- case: happy
  given: ventajas cabe en la ventana y no hay _interacción con la consulta_ ni _movimiento reducido_
  when: el _visitante_ sube y se detiene con ventajas ocupando más espacio en la ventana que cualquier otra sección
  then: la página se desplaza suavemente hasta centrarla
- case: edge
  given: sección más alta que la ventana
  when: el _visitante_ deja de desplazarse dentro de ella
  then: la página queda donde el _visitante_ la dejó
feasibility: Viable midiendo la sección y la ventana al terminar el desplazamiento.
size: M
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-17
refines: REQ-0208
```

## REQ-0225

```yaml requirement
uid: REQ-0225
level: software
kind: functional
criticality: medium
statement: El footer siempre se puede alcanzar y leer completo.
acceptance_criteria:
- case: happy
  given: página abierta
  when: el _visitante_ baja hasta el final y deja de desplazarse
  then: el footer queda a la vista y la página no vuelve a la sección anterior
- case: edge
  given: footer más alto que la ventana
  when: el _visitante_ lo recorre
  then: puede leerlo de principio a fin
feasibility: Viable si el final de la página queda fuera del centrado.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-17
refines: REQ-0208
```

## REQ-0226

```yaml requirement
uid: REQ-0226
level: software
kind: functional
criticality: high
statement: El _centrado automático_ no impide alcanzar el contenido de una sección más alta que la ventana.
acceptance_criteria:
- case: happy
  given: _sección de consulta_ más alta que la ventana
  when: el _visitante_ se desplaza hasta su último botón
  then: el botón queda a la vista y se puede pulsar
- case: error
  given: sección que deja de caber al reducir la ventana o abrir una respuesta
  when: el _visitante_ se desplaza dentro de ella
  then: puede leer y alcanzar todo su contenido
feasibility: Viable si la altura se mide en cada centrado, no sólo al cargar.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-6
refines: REQ-0209
```

## REQ-0227

```yaml requirement
uid: REQ-0227
level: software
kind: functional
criticality: high
statement: La _interacción con la consulta_ suspende el _centrado automático_.
acceptance_criteria:
- case: happy
  given: foco en un campo de la _sección de consulta_, que cabe en la ventana
  when: el _visitante_ se desplaza y se detiene
  then: la página queda donde la dejó
- case: edge
  given: selector de opciones abierto, _sesión de voz_ activa o propuesta por confirmar
  when: el _visitante_ se desplaza y se detiene
  then: la página queda donde la dejó
- case: edge
  given: _visitante_ que acaba de pulsar en el _brief_ durante la _revisión_, o _envío pendiente_
  when: el contenido de la sección cambia de altura
  then: la página no se mueve por el _centrado automático_
feasibility: Viable; esta regla prevalece sobre el centrado de las secciones que caben en la ventana.
size: M
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-6
refines: REQ-0209
```

<!-- Movimiento reducido -->

## REQ-0228

```yaml requirement
uid: REQ-0228
level: software
kind: functional
criticality: high
statement: Con _movimiento reducido_ la página muestra todo su contenido sin animaciones.
acceptance_criteria:
- case: happy
  given: _movimiento reducido_ activo
  when: se abre la página
  then: el video está en pausa y los textos, enlaces y tarjetas se ven desde el principio, sin entradas animadas
- case: edge
  given: _movimiento reducido_ activo y un _panel narrativo_ visible
  when: un gesto cambia de panel
  then: el panel contiguo aparece de inmediato, sin destello, desenfoque del video ni zoom
- case: edge
  given: _movimiento reducido_ activo
  when: se pulsa un enlace interno o una flecha
  then: la página muestra el destino de inmediato, sin desplazamiento animado
- case: edge
  given: _movimiento reducido_ activo y una sección que cabe en la ventana
  when: el _visitante_ deja de desplazarse
  then: la página queda donde la dejó, sin _centrado automático_
- case: edge
  given: _movimiento reducido_ activo y menú cerrado
  when: se pulsa MENU o el botón de hamburguesa
  then: el menú ocupa la pantalla completa y todos sus enlaces se ven de inmediato
- case: edge
  given: _movimiento reducido_ activo
  when: se miran las tarjetas de cristal
  then: conservan su desenfoque fijo
feasibility: Viable con la preferencia del sistema; prevalece sobre el centrado de las secciones.
size: M
environment:
- element: preferencias del sistema del visitante
  impact: lectura de prefers-reduced-motion al cargar y al cambiar
derived_from: presentacion#INV-7
refines: REQ-0208
```

## REQ-0229

```yaml requirement
uid: REQ-0229
level: software
kind: functional
criticality: medium
statement: Con _movimiento reducido_ el orbe queda quieto y el _panel de voz_ sigue indicando el estado.
acceptance_criteria:
- case: happy
  given: _movimiento reducido_ activo y voz en reposo
  when: se mira el _panel de voz_
  then: el orbe no se mueve y se lee MODO REPOSO ACTIVO
- case: edge
  given: _movimiento reducido_ activo y _sesión de voz_ lista
  when: se mira el _panel de voz_
  then: el orbe no se mueve y se lee ESCUCHANDO VOZ ACTIVA
- case: edge
  given: _movimiento reducido_ activo
  when: se pasa el puntero sobre el orbe
  then: no cambia de escala
feasibility: Viable si el estado se lee en texto y no sólo en el orbe.
size: S
environment:
- element: preferencias del sistema del visitante
  impact: lectura de prefers-reduced-motion al cargar y al cambiar
derived_from: presentacion#INV-7
refines: REQ-0208
```

## REQ-0230

```yaml requirement
uid: REQ-0230
level: software
kind: functional
criticality: high
statement: Un cambio de la preferencia de _movimiento reducido_ se aplica con la página abierta.
acceptance_criteria:
- case: happy
  given: página abierta con animaciones
  when: el _visitante_ activa _movimiento reducido_
  then: el video se pausa y cesan las animaciones sin recargar la página
- case: edge
  given: página abierta con _movimiento reducido_
  when: el _visitante_ lo desactiva
  then: el video se reproduce y vuelven las animaciones sin recargar la página
- case: error
  given: datos escritos en la _captura_
  when: cambia la preferencia
  then: los datos y el paso en que estaba se conservan
feasibility: Viable escuchando el cambio de la preferencia.
size: S
environment:
- element: preferencias del sistema del visitante
  impact: lectura de prefers-reduced-motion al cargar y al cambiar
derived_from: presentacion#INV-7
refines: REQ-0209
```

<!-- Estética -->

## REQ-0231

```yaml requirement
uid: REQ-0231
level: software
kind: constraint
criticality: low
statement: La página usa la paleta Silk Veil Liquid Glass.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se miran fondo, texto y acentos
  then: 'el fondo es #0D1722, el texto #EAF1F5 y los acentos #0D9488, #06B6D4, #3B82F6 y #34D399'
- case: edge
  given: video en reproducción
  when: se mira el fondo
  then: una viñeta oscura cubre el video
feasibility: Viable con los valores del prototipo.
size: S
environment: none
derived_from: presentacion#INV-8
refines: REQ-0208
```

## REQ-0232

```yaml requirement
uid: REQ-0232
level: software
kind: constraint
criticality: low
statement: El formulario, el _panel de voz_ y las tarjetas de ventajas son tarjetas de cristal translúcido.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se miran esas tarjetas
  then: son translúcidas, desenfocan lo que tienen detrás y su radio es de 28 px
- case: edge
  given: envío fallido, _envío pendiente_ o _brief_ en _revisión_
  when: se mira la tarjeta del formulario
  then: conserva el mismo estilo
feasibility: Viable; los estados que el prototipo no tiene reciben el mismo estilo.
size: M
environment: none
derived_from: presentacion#INV-8
refines: REQ-0208
```

## REQ-0233

```yaml requirement
uid: REQ-0233
level: software
kind: constraint
criticality: medium
statement: La página usa únicamente fuentes del sistema.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se miran los textos
  then: usan Helvetica Neue, Helvetica, Arial o sans-serif, en ese orden de preferencia
- case: edge
  given: página abierta
  when: se revisan las peticiones de red
  then: no se descarga ninguna fuente
feasibility: Viable sin recursos adicionales.
size: S
environment: none
derived_from: presentacion#INV-8
refines: REQ-0211
```

<!-- Navegación -->

## REQ-0234

```yaml requirement
uid: REQ-0234
level: software
kind: functional
criticality: medium
statement: Los enlaces internos apuntan únicamente a las cuatro secciones de la página.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se revisan los enlaces internos de navbar, menú y footer
  then: 'apuntan sólo a #inicio, #_captura_, #ventajas y #preguntas'
- case: edge
  given: página abierta
  when: se busca cada uno de esos destinos
  then: existe exactamente una vez
feasibility: Viable con identificadores fijos.
size: S
environment: none
derived_from: presentacion#INV-9
refines: REQ-0208
```

## REQ-0235

```yaml requirement
uid: REQ-0235
level: software
kind: functional
criticality: medium
statement: Un enlace interno lleva a su sección.
acceptance_criteria:
- case: happy
  given: navbar o footer visible
  when: se pulsa INICIO, FORMULARIO & VOZ, VENTAJAS o PREGUNTAS
  then: la página se desplaza al primer _panel narrativo_, la _sección de consulta_, ventajas o preguntas frecuentes, respectivamente
- case: edge
  given: navbar visible
  when: se pulsa TBO STUDIO
  then: la página se desplaza al primer _panel narrativo_
feasibility: Viable con desplazamiento a un destino interno; la marca lleva al inicio, como en el prototipo.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-9
refines: REQ-0208
```

## REQ-0236

```yaml requirement
uid: REQ-0236
level: software
kind: functional
criticality: medium
statement: Desde 1024 px la navbar muestra los enlaces de sección y MENU.
acceptance_criteria:
- case: happy
  given: ventana de 1024 px o más
  when: se mira la navbar
  then: muestra únicamente TBO STUDIO, INICIO, FORMULARIO & VOZ, VENTAJAS, PREGUNTAS y MENU
- case: edge
  given: ventana de 1024 px o más
  when: se busca NEWS
  then: no aparece
feasibility: Viable con un punto de corte de ancho.
size: S
environment: none
derived_from: presentacion#INV-10
refines: REQ-0208
```

## REQ-0237

```yaml requirement
uid: REQ-0237
level: software
kind: functional
criticality: medium
statement: Por debajo de 1024 px la navbar muestra únicamente TBO STUDIO y el botón de hamburguesa.
acceptance_criteria:
- case: happy
  given: ventana de 1023 px o menos
  when: se mira la navbar
  then: muestra TBO STUDIO y el botón de hamburguesa, sin enlaces de sección ni MENU
- case: edge
  given: ventana de 1023 px o menos
  when: se pulsa el botón de hamburguesa
  then: el menú ofrece las cuatro secciones
feasibility: Viable con un punto de corte de ancho; el cliente decidió no repetir MENU junto a la hamburguesa.
size: S
environment: none
derived_from: presentacion#INV-10
refines: REQ-0208
```

## REQ-0238

```yaml requirement
uid: REQ-0238
level: software
kind: functional
criticality: low
statement: La navbar sale de la pantalla con el scroll.
acceptance_criteria:
- case: happy
  given: página abierta en el primer _panel narrativo_
  when: se baja a la _sección de consulta_
  then: la navbar ya no está a la vista
- case: edge
  given: _sección de consulta_ visible
  when: se sube al primer _panel narrativo_
  then: la navbar vuelve a estar a la vista
feasibility: Viable sin posición fija.
size: S
environment: none
derived_from: presentacion#INV-10
refines: REQ-0208
```

## REQ-0239

```yaml requirement
uid: REQ-0239
level: software
kind: functional
criticality: low
statement: Los elementos de la navbar aparecen con una entrada escalonada.
acceptance_criteria:
- case: happy
  given: página sin _movimiento reducido_
  when: se abre
  then: los elementos de la navbar aparecen uno tras otro y quedan visibles
feasibility: Viable con la entrada del prototipo.
size: S
environment: none
derived_from: presentacion#INV-10
refines: REQ-0208
```

## REQ-0240

```yaml requirement
uid: REQ-0240
level: software
kind: functional
criticality: medium
statement: MENU y el botón de hamburguesa abren el menú a pantalla completa.
acceptance_criteria:
- case: happy
  given: menú cerrado y página sin _movimiento reducido_
  when: se pulsa MENU o el botón de hamburguesa
  then: el menú ocupa la pantalla completa y sus enlaces aparecen uno tras otro
- case: edge
  given: menú abierto
  when: se mira su contenido
  then: contiene únicamente la marca, el botón Cerrar y los enlaces INICIO, FORMULARIO & VOZ, VENTAJAS y PREGUNTAS
feasibility: Viable; el cliente decidió quitar la línea inferior del prototipo.
size: S
environment: none
derived_from: presentacion#INV-11
refines: REQ-0208
```

## REQ-0241

```yaml requirement
uid: REQ-0241
level: software
kind: functional
criticality: medium
statement: La página no se desplaza mientras el menú está abierto.
acceptance_criteria:
- case: happy
  given: menú abierto
  when: se usa la rueda, se desliza o se pulsan teclas de desplazamiento
  then: la página detrás del menú no se mueve
- case: edge
  given: menú abierto
  when: se cierra por cualquier medio
  then: la página vuelve a poder desplazarse
feasibility: Viable bloqueando el desplazamiento del documento.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-11
refines: REQ-0208
```

## REQ-0242

```yaml requirement
uid: REQ-0242
level: software
kind: functional
criticality: medium
statement: Cerrar y Escape cierran el menú en la misma posición de la página.
acceptance_criteria:
- case: happy
  given: menú abierto
  when: se pulsa Cerrar o la tecla Escape
  then: el menú se cierra y la página está donde estaba al abrirlo
- case: edge
  given: menú cerrado
  when: se pulsa Escape
  then: la página no cambia de posición ni abre el menú
feasibility: Viable con un control y una tecla.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-11
refines: REQ-0208
```

## REQ-0243

```yaml requirement
uid: REQ-0243
level: software
kind: functional
criticality: medium
statement: Elegir una sección en el menú lo cierra y lleva a ella.
acceptance_criteria:
- case: happy
  given: menú abierto
  when: se elige una sección
  then: el menú se cierra y la página se desplaza a esa sección
- case: edge
  given: menú abierto desde la misma sección que se elige
  when: se elige esa sección
  then: el menú se cierra y la sección queda a la vista
feasibility: Viable con el mismo desplazamiento que los enlaces.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-11
refines: REQ-0208
```

## REQ-0244

```yaml requirement
uid: REQ-0244
level: software
kind: functional
criticality: high
statement: Usar la _presentación de TBO_ no altera la consulta en curso.
acceptance_criteria:
- case: happy
  given: datos escritos en la _captura_
  when: se navega, se abre y cierra el menú y se abren preguntas
  then: los datos y el paso en que estaba se conservan
- case: edge
  given: _sesión de voz_ activa
  when: se navega, se abre y cierra el menú y se abren preguntas
  then: la _sesión de voz_ sigue activa
- case: error
  given: _brief_ sin confirmar
  when: se navega, se abre y cierra el menú y se abren preguntas
  then: no se envía la _solicitud_
feasibility: Viable si la presentación no comparte estado con la consulta.
size: S
environment: none
derived_from: presentacion#INV-12
refines: REQ-0002
```

## REQ-0245

```yaml requirement
uid: REQ-0245
level: software
kind: functional
criticality: high
statement: Recorrer la _presentación de TBO_ no llama a los servicios de la consulta.
acceptance_criteria:
- case: happy
  given: página recién abierta
  when: se recorre entera sin usar el micrófono ni confirmar
  then: no hay peticiones a token-issuer ni a lead-submitter
- case: error
  given: página recién abierta
  when: el video de fondo no carga
  then: tampoco hay peticiones a token-issuer ni a lead-submitter
feasibility: 'Viable: la presentación es contenido local de frontend.'
size: S
environment: none
derived_from: presentacion#INV-12
refines: REQ-0210
```

<!-- Consulta, ventajas, preguntas y footer -->

## REQ-0246

```yaml requirement
uid: REQ-0246
level: software
kind: functional
criticality: medium
statement: La _sección de consulta_ distribuye el formulario y el _panel de voz_ según el ancho de la ventana.
acceptance_criteria:
- case: happy
  given: ventana de 1024 px o más
  when: se mira la _sección de consulta_
  then: el formulario está a la izquierda con el 72 % del ancho y el _panel de voz_ a la derecha con el 28 %, sin contar la separación entre ambos
- case: edge
  given: ventana de 1023 px o menos
  when: se mira la _sección de consulta_
  then: el formulario está primero y el _panel de voz_ debajo
feasibility: Viable con un punto de corte de ancho.
size: S
environment: none
derived_from: presentacion#INV-18
refines: REQ-0208
```

## REQ-0247

```yaml requirement
uid: REQ-0247
level: software
kind: functional
criticality: low
statement: La _sección de consulta_ lleva sus títulos aprobados.
acceptance_criteria:
- case: happy
  given: _sección de consulta_ visible
  when: se lee su encabezado
  then: dice _Captura_ inteligente y «Escribe tus datos en nuestra interfaz o deja que el asistente de voz complete los campos conversando contigo.»
- case: happy
  given: _sección de consulta_ visible durante la _captura_
  when: se lee el título del formulario
  then: dice Inicia una consulta
feasibility: Viable con textos fijos; el encabezado es el del prototipo, que el cambio 44 no retira.
size: S
environment: none
derived_from: presentacion#INV-18
refines: REQ-0208
```

## REQ-0248

```yaml requirement
uid: REQ-0248
level: software
kind: functional
criticality: low
statement: La sección de ventajas muestra únicamente su título y tres tarjetas.
acceptance_criteria:
- case: happy
  given: ventajas visible
  when: se mira su contenido
  then: contiene el título ¿Por qué elegir TBO Studio? y tres tarjetas con icono, etiqueta, título y texto
- case: edge
  given: ventajas visible
  when: se buscan Diferenciales Clave, un subtítulo y Conoce más
  then: no aparecen
feasibility: Viable con contenido fijo.
size: S
environment: none
derived_from: presentacion#INV-19
refines: REQ-0208
```

## REQ-0249

```yaml requirement
uid: REQ-0249
level: software
kind: functional
criticality: medium
statement: Cada tarjeta de ventajas muestra su texto aprobado.
acceptance_criteria:
- case: happy
  given: ventajas visible
  when: se lee la primera tarjeta
  then: dice Velocidad, «Escribe o habla» y «Completa la consulta con el teclado o con la voz. Puedes alternar cuando quieras.»
- case: happy
  given: ventajas visible
  when: se lee la segunda tarjeta
  then: dice Privacidad, «Tú decides qué se envía» y «El micrófono se activa sólo cuando lo pulsas. La consulta llega a TBO sólo cuando la confirmas.»
- case: happy
  given: ventajas visible
  when: se lee la tercera tarjeta
  then: dice Rendimiento, «Todo en un resumen» y «TBO recibe tu contacto y los detalles del proyecto juntos, listos para revisar.»
feasibility: Viable con textos fijos, propuestos en el cambio 44.
size: S
environment: none
derived_from: presentacion#INV-19
refines: REQ-0208
```

## REQ-0250

```yaml requirement
uid: REQ-0250
level: software
kind: functional
criticality: low
statement: Las tarjetas de ventajas aparecen al entrar en pantalla.
acceptance_criteria:
- case: happy
  given: página sin _movimiento reducido_ y ventajas fuera de la pantalla
  when: el _visitante_ llega a ventajas
  then: las tres tarjetas aparecen con una entrada animada y quedan visibles
- case: edge
  given: tarjetas ya mostradas
  when: el _visitante_ se va y vuelve a ventajas
  then: las tarjetas siguen visibles
feasibility: Viable con la entrada del prototipo, que ocurre una vez.
size: S
environment:
- element: navegador del visitante
  impact: desplazamiento, foco y eventos de rueda, toque y teclado de la página
derived_from: presentacion#INV-19
refines: REQ-0208
```

## REQ-0251

```yaml requirement
uid: REQ-0251
level: software
kind: functional
criticality: low
statement: La sección de preguntas frecuentes muestra únicamente su título y el acordeón.
acceptance_criteria:
- case: happy
  given: preguntas frecuentes visible
  when: se mira su contenido
  then: contiene el título Preguntas frecuentes y seis preguntas
- case: edge
  given: preguntas frecuentes visible
  when: se busca Claridad Total
  then: no aparece
feasibility: Viable con contenido fijo.
size: S
environment: none
derived_from: presentacion#INV-20
refines: REQ-0208
```

## REQ-0252

```yaml requirement
uid: REQ-0252
level: software
kind: functional
criticality: medium
statement: El acordeón mantiene abierta como máximo una pregunta.
acceptance_criteria:
- case: happy
  given: página recién abierta
  when: se llega a preguntas frecuentes
  then: sólo la primera está abierta
- case: happy
  given: una pregunta abierta
  when: se pulsa otra
  then: se abre la pulsada y se cierra la anterior
- case: edge
  given: una pregunta abierta
  when: se pulsa esa misma
  then: se cierra y no queda ninguna abierta
feasibility: Viable con un único índice abierto.
size: S
environment: none
derived_from: presentacion#INV-13
refines: REQ-0208
```

## REQ-0253

```yaml requirement
uid: REQ-0253
level: software
kind: functional
criticality: medium
statement: Las cinco primeras preguntas frecuentes muestran su texto aprobado.
acceptance_criteria:
- case: happy
  given: preguntas frecuentes visible
  when: se abre la pregunta 1
  then: se lee «¿Cómo funciona la _captura_ por voz?» y la respuesta «Pulsa el micrófono y habla. El asistente, basado en Gemini Live, completa el formulario mientras conversas. Si ya escribiste un dato, te pregunta antes de cambiarlo.»
- case: happy
  given: preguntas frecuentes visible
  when: se abre la pregunta 2
  then: se lee «¿Puedo completar la consulta sin usar la voz?» y la respuesta «Sí. El formulario funciona completo sin micrófono y sin crear una cuenta.»
- case: happy
  given: preguntas frecuentes visible
  when: se abre la pregunta 3
  then: se lee «¿Cómo se protegen mis datos?» y la respuesta «La consulta viaja cifrada por HTTPS y los registros técnicos no incluyen tus datos personales. Si usas la voz, el audio va directamente a Gemini con una credencial temporal de un solo uso.»
- case: happy
  given: preguntas frecuentes visible
  when: se abre la pregunta 4
  then: se lee «¿A dónde llega mi consulta?» y la respuesta «Al registro comercial de TBO, después de que la revisas y la confirmas. El sitio no tiene una base de datos propia.»
- case: happy
  given: preguntas frecuentes visible
  when: se abre la pregunta 5
  then: se lee «¿Funciona en el móvil?» y la respuesta «Sí, el diseño se adapta a móvil y escritorio. Si el micrófono no está disponible, puedes escribir.»
feasibility: Viable con textos fijos, propuestos en el cambio 44.
size: S
environment: none
derived_from: presentacion#INV-13
refines: REQ-0208
```

## REQ-0254

```yaml requirement
uid: REQ-0254
level: software
kind: functional
criticality: medium
statement: La sexta pregunta frecuente presenta los servicios de TBO.
acceptance_criteria:
- case: happy
  given: preguntas frecuentes visible
  when: se abre la pregunta 6
  then: se lee «¿Qué proyectos hace TBO?» y la respuesta «Landing pages, e-commerce, aplicaciones web, rediseños o migraciones y automatización con IA. Si tu proyecto es otro, cuéntanoslo y lo evaluamos.»
- case: edge
  given: ningún dato escrito en la _captura_
  when: se abre la pregunta 6
  then: la respuesta se lee completa
feasibility: Viable con texto fijo, aprobado por el cliente; nombra los tipos de proyecto del catálogo.
size: S
environment: none
derived_from: presentacion#INV-16
refines: REQ-0208
```

## REQ-0255

```yaml requirement
uid: REQ-0255
level: software
kind: functional
criticality: high
statement: Los textos de la página sólo afirman lo que el producto hace.
acceptance_criteria:
- case: happy
  given: página abierta, incluidos todos los estados de la consulta
  when: se leen sus textos
  then: ninguno promete un plazo de respuesta
- case: error
  given: página abierta, incluidos todos los estados de la consulta
  when: se buscan métricas que nadie mide, como Sistemas operando al 99.98%
  then: no aparecen
- case: error
  given: página abierta, incluidos todos los estados de la consulta
  when: se buscan destinos o integraciones inexistentes, como Airtable, HubSpot o Notion
  then: no aparecen
feasibility: Viable revisando los textos fijos de toda la página.
size: S
environment: none
derived_from: presentacion#INV-14
refines: REQ-0208
```

## REQ-0256

```yaml requirement
uid: REQ-0256
level: software
kind: functional
criticality: medium
statement: Los únicos enlaces externos son los dos perfiles de GitHub del footer.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se revisan los enlaces externos
  then: son https://github.com/Trazodigital y https://github.com/MFei8ht, ambos en el footer
- case: edge
  given: página abierta
  when: se buscan enlaces legales o de redes sociales
  then: no aparecen
feasibility: Viable con dos destinos fijos.
size: S
environment: none
derived_from: presentacion#INV-15
refines: REQ-0208
```

## REQ-0257

```yaml requirement
uid: REQ-0257
level: software
kind: functional
criticality: medium
statement: Todo elemento con aspecto de enlace tiene destino.
acceptance_criteria:
- case: happy
  given: página abierta
  when: se pulsa cada elemento con aspecto de enlace
  then: lleva a una de las cuatro secciones o a uno de los dos perfiles de GitHub
- case: edge
  given: página abierta
  when: 'se buscan enlaces vacíos o que apunten sólo a #'
  then: no hay ninguno
feasibility: Viable revisando todos los enlaces.
size: S
environment: none
derived_from: presentacion#INV-15
refines: REQ-0208
```

## REQ-0258

```yaml requirement
uid: REQ-0258
level: software
kind: functional
criticality: high
statement: Un enlace de GitHub conserva la consulta abierta.
acceptance_criteria:
- case: happy
  given: footer visible
  when: se pulsa un enlace de GitHub
  then: el perfil se abre en otra pestaña
- case: error
  given: consulta a medio completar
  when: se pulsa un enlace de GitHub y se vuelve a la pestaña del sitio
  then: los datos y el paso en que estaba se conservan
feasibility: Viable abriendo el destino en otra pestaña.
size: S
environment:
- element: github.com
  impact: apertura de un perfil público en otra pestaña, sin datos de la consulta
derived_from: presentacion#INV-15
refines: REQ-0209
```

## REQ-0259

```yaml requirement
uid: REQ-0259
level: software
kind: functional
criticality: low
statement: El footer contiene únicamente los elementos aprobados.
acceptance_criteria:
- case: happy
  given: footer visible
  when: se mira su contenido
  then: contiene TBO STUDIO, «Cuéntanos tu proyecto, por escrito o por voz.», los enlaces a las cuatro secciones, el copyright y los dos enlaces a GitHub
- case: happy
  given: footer visible
  when: se lee el copyright
  then: dice © con el año en curso, TBO STUDIO — Trazodigital. Todos los derechos reservados.
- case: edge
  given: footer visible
  when: se buscan la cápsula verde de estado y las columnas Solución, Arquitectura y Legal
  then: no aparecen
feasibility: Viable con contenido fijo.
size: S
environment: none
derived_from: presentacion#INV-21
refines: REQ-0208
```

<!-- Observabilidad -->

## REQ-0260

```yaml requirement
uid: REQ-0260
level: software
kind: observability
criticality: medium
statement: La instrumentación emite los eventos técnicos del flujo de _presentación de TBO_ una vez por carga de la página.
acceptance_criteria:
- case: happy
  given: receptor disponible
  when: se abre la página y el video empieza a reproducirse
  then: emite tbo.presentacion.start y tbo.presentacion.end con event, requirement y correlation_id de esa carga
- case: error
  given: receptor disponible
  when: el video no carga o el navegador impide reproducirlo
  then: emite tbo.presentacion.error en lugar de tbo.presentacion.end, con event, requirement, correlation_id y el código del fallo
- case: edge
  given: receptor disponible y _movimiento reducido_ activo
  when: se abre la página y el video queda en pausa
  then: emite tbo.presentacion.start y tbo.presentacion.end, no tbo.presentacion.error
feasibility: Viable con el receptor de telemetría existente; navegar y abrir preguntas no emiten eventos.
size: S
environment:
- element: receptores externos de telemetría
  impact: envíos técnicos best-effort sin garantía de persistencia ni contenido personal
derived_from: presentacion#INV-2
refines: REQ-0017
metric: eventos esperados emitidos con receptor disponible
threshold: == 100 %
measurement_method:
  instrument: integration
  window: one test run
  sample: 'one page load per outcome: video playing, video not loading, autoplay blocked, reduced motion'
events:
- tbo.presentacion.start
- tbo.presentacion.end
- tbo.presentacion.error
watched_by:
- 'Comprobación de integración: cada evento esperado y sus campos event, requirement y correlation_id; ausencia detectada hace fallar la prueba.'
```

## REQ-0266

```yaml requirement
uid: REQ-0266
level: software
kind: security
criticality: high
statement: Los eventos del flujo de _presentación de TBO_ excluyen datos personales, campos, audio y credenciales.
acceptance_criteria:
- case: happy
  given: datos señuelo escritos en la _captura_
  when: se emiten tbo.presentacion.start y tbo.presentacion.end
  then: no incluyen datos personales, campos, audio, tokens ni claves
- case: error
  given: datos señuelo escritos en la _captura_
  when: se emite tbo.presentacion.error
  then: tampoco los incluye
feasibility: 'Viable: los eventos sólo llevan su nombre, el requisito, el identificador de la carga y un código de fallo.'
size: S
environment:
- element: receptores externos de telemetría
  impact: envíos técnicos best-effort sin garantía de persistencia ni contenido personal
derived_from: presentacion#frontend
refines: REQ-0017
metric: filtraciones de datos protegidos en eventos
threshold: == 0 filtraciones
measurement_method:
  instrument: security
  window: one test run
  sample: 'one page load per outcome: video playing, video not loading, autoplay blocked, reduced motion; with canary data'
```

## REQ-0267

```yaml requirement
uid: REQ-0267
level: software
kind: reliability
criticality: high
statement: Los fallos de telemetría no alteran ni bloquean la _presentación de TBO_ ni la consulta.
acceptance_criteria:
- case: happy
  given: receptor de telemetría que no responde
  when: se abre la página y se recorre
  then: la _presentación de TBO_ y la consulta funcionan igual que con el receptor disponible, sin esperarlo
- case: error
  given: receptor de telemetría que falla y video que no carga
  when: se abre la página
  then: 'el contenido sigue completo sobre el fondo #0D1722 y la consulta está disponible'
feasibility: Viable con envíos que nunca se esperan, como en los flujos existentes.
size: S
environment:
- element: receptores externos de telemetría
  impact: envíos técnicos best-effort sin garantía de persistencia ni contenido personal
derived_from: presentacion#frontend
refines: REQ-0025
metric: alteraciones o bloqueos funcionales por fallo del sink
threshold: == 0 alteraciones
measurement_method:
  instrument: integration
  window: one test run
  sample: 'one page load per outcome: video playing, video not loading, autoplay blocked, reduced motion; with failing and indefinitely pending sinks'
```
