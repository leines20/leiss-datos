# Leiss Boutique — lista de productos (se actualiza sola)

Este repositorio solo guarda **la lista de artículos a la venta** de la tienda de Depop
[@leissboutique](https://www.depop.com/leissboutique/). Es la misma información que ya se ve en Depop.

La página **leissboutique.com** lee `products.json` de aquí cada vez que alguien la abre.
Así la página se actualiza **sin volver a publicarla en Netlify** (no gasta créditos).

```
Tu computadora (cada 2 h) → lee depop.com/leissboutique → products.json → este repositorio → leissboutique.com
```

## Instalar en tu computadora (una sola vez)

1. Instala **Git**: https://git-scm.com (siguiente, siguiente…).
2. Instala **Node.js** (botón LTS): https://nodejs.org
3. Abre **PowerShell** (botón Inicio → escribe "PowerShell") y pega, una línea a la vez:

```
cd $HOME\Documents
git clone https://github.com/leines20/leiss-datos.git
cd leiss-datos
npm install
npx playwright install chromium
git config user.name "leines20"
git config user.email "TU-CORREO-DE-GITHUB"
npm run sync:test
```

El último comando debe decir algo como **"Encontrados 24 artículos a la venta"**.

4. Prueba la actualización de verdad (la primera vez Git abre una ventana para iniciar sesión en GitHub):

```
npm run sync
```

## Que corra solo cada 2 horas (Windows)

1. Abre **Programador de tareas** → **Crear tarea básica**.
2. Nombre: `Actualizar Leiss Boutique` → Desencadenador: **Diariamente** → Acción: **Iniciar un programa**.
3. Programa: elige `actualizar-tienda.bat` dentro de `Documentos\leiss-datos`.
4. Termina, abre la tarea → **Desencadenadores** → **Editar** → marca **Repetir la tarea cada 2 horas** durante **Indefinidamente**.
5. Pestaña **Condiciones**: si es laptop, desmarca "Iniciar la tarea solo si el equipo está conectado a corriente alterna".

Para actualizar al instante: doble clic en `actualizar-tienda.bat`. El resultado queda en `sync-log.txt`.

## Cosas útiles

- **Nombre en español para un artículo nuevo:** edita `products.json` y agrega `"es": "Nombre en español"` a ese artículo.
  También puedes poner `"cat"` (`sets`, `tops`, `bottoms`, `outer`) o `"isNew": true`. El robot lo respeta siempre.
- **Seguridad:** si un día la lectura falla y trae muy pocos artículos, la lista anterior se queda igual.
- La página tarda hasta ~5 minutos en mostrar un cambio después de que se sube.
