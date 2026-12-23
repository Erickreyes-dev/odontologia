# Estilo de las páginas públicas

Aplica a la landing de la plataforma (`/`) y a la página de cada clínica (`clinica.dominio`).
El código está en `app/(public)/components/landing/`.

## Idea

El producto se muestra, no se describe. La portada reproduce un día de la clínica: las citas se atienden, sube lo cobrado y sale el recibo impreso. El odontograma no va en la landing. No usamos fotos de archivo ni ilustraciones genéricas.

## Color

| Uso | Claro | Oscuro |
| --- | --- | --- |
| Botón principal | `cyan-700` con texto blanco | `cyan-400` con texto `slate-950` |
| Portada, cierre, encabezado y paneles | `#062a38` | `#062a38` |
| Color de impacto: recibo, página de la clínica, promociones | `cyan-300` con texto `#062a38` | igual |
| Texto secundario sobre `#062a38` | `#c5dbe3`, `#9fc3d0` | igual |
| Dientes (solo dentro del sistema) | marfil, `#d8c496` a `#fdf9ef` | igual |

- `cyan-600` con texto blanco no tiene contraste suficiente para texto normal; en botones usa `cyan-700`.
- Rojo, azul y gris de los tratamientos son los mismos del odontograma del sistema. No se usan como decoración.

## Letra

- Titulares: Funnel Display (`font.ts`), pesos 600 y 700.
- Texto: Geist, que ya carga el layout.
- Los titulares de dos ideas llevan la segunda en gris.
- Nada por debajo de 11 px. Cifras con `tabular-nums`.

## Composición

- Ancho máximo de 1240 px. Secciones separadas por líneas finas, no por tarjetas sueltas.
- Tiene que funcionar a 320 px sin desplazamiento horizontal.

## Movimiento

- Cada animación cuenta algo del producto: el recibo se imprime, el número baja mientras caen los gastos, la solicitud entra al calendario. Nada se mueve solo por adorno.
- La entrada de las portadas es CSS. Lo que depende del scroll usa GSAP y vive en `motion.tsx` (`data-words`, `data-rise`, `data-draw`, `useScene`, `Count`).
- Solo se oculta lo que está debajo de la pantalla al cargar. Lo visible nunca parpadea.
- Si algo se mueve solo por más de cinco segundos, lleva botón de pausa.
- Con "reducir movimiento" activo, todo aparece en su estado final y se entiende igual.
- Dentro del sistema, las animaciones duran menos de medio segundo y no bloquean.

## Textos

- Solo se anuncia lo que el sistema hace hoy. Sin cifras de resultados que no podamos demostrar.
- Los datos inventados se rotulan como "Datos de ejemplo".
- Los montos de ejemplo van en lempiras (`money.ts`). Los paquetes se escriben con `US$`, porque PayPal los cobra en dólares.
- No se anuncia el envío de citas por WhatsApp hasta que funcione. Hoy se envían por correo.
- Español e inglés viven juntos en `content.ts` y `clinic-landing.tsx`. Al cambiar uno, cambia el otro.

## Odontograma del sistema

Vive en `components/odontograma/` y lo comparten la consulta y el perfil del paciente.

- Mesial mira siempre a la línea media; vestibular, siempre hacia afuera de la boca.
- El color es del tratamiento. La forma dibujada en el diente dice qué se hizo, para no depender solo del color.
- Solo se anima lo que se acaba de marcar. Lo guardado aparece quieto.
- Los `treatmentId` y colores ya están guardados en consultas: no se renombran.
