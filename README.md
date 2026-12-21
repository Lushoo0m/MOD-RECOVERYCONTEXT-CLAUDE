# recuperacion

Mod para Claude Code que le da a cada rol (chat permanente) un contexto de recuperación.

| Comando | Qué hace |
| --- | --- |
| `/checkpoint [rol]` | Resume el chat y lo guarda en `.claude/recovery/<rol>.md` (con fecha y hora) y como comentario en el issue de checkpoints del rol. Antes de subirlo quita claves, tokens, emails, teléfonos y material personal o académico, y te dice qué quitó. Si el rol no tiene issue, avisa y no lo crea. |
| `/limpiar` | Limpia el contexto. Si no hay checkpoint posterior al último trabajo, pregunta «No hay checkpoint reciente, ¿limpio igual?». `/limpiar si` limpia igual. |
| `/checkpoints` | Abre el panel lateral de checkpoints. |
| `/retomar [rol]` | Carga el último checkpoint: primero de GitHub, si no hay, del archivo local. |

Al abrir un chat con checkpoint guardado aparece un aviso.

- **App de escritorio (local y nube):** panel «Checkpoints» en el panel lateral, que se abre
  con el botón ▢ de la barra de arriba o con `/checkpoints`. No ocupa lugar sobre el chat.
  En sesiones locales de la pestaña Code, además, un ícono 🔖 al costado del cuadro de texto.
- **Terminal:** ícono 🔖 al costado del cuadro de texto (o arriba, si no hay lugar).
- **Celular y VS Code:** ícono 🔖 arriba del cuadro de texto, que se despliega al tocarlo.

El issue de un rol es el issue **abierto** con la etiqueta `checkpoints` cuyo título termina
en `· <rol>` (por ejemplo «Checkpoints · lider-finanzas»).

`.claude/recovery/` se agrega a `.git/info/exclude`: no se sube a GitHub ni crea commits.
En Harness, `/checkpoint` y `/retomar` usan las skills propias de Harness.

## Instalar en Windows

1. Actualizá Claude Code (en PowerShell): `claude update`.
2. Instalá Git y GitHub CLI (en PowerShell, una línea por vez):
   `winget install Git.Git`
   `winget install GitHub.cli`
   Cerrá y volvé a abrir PowerShell.
3. Conectá GitHub (elegí GitHub.com, HTTPS y «Login with a web browser»):
   `gh auth login`
   `gh auth setup-git`
4. Instalá el mod (en PowerShell, una línea por vez):
   `claude plugin marketplace add Lushoo0m/MOD-RECOVERYCONTEXT-CLAUDE`
   `claude plugin install recuperacion@claude-recuperacion`
   Si pregunta el alcance, elegí «user» con Enter.
   En la app de escritorio: **+** junto al cuadro de texto → **Plugins** → **Add marketplace**
   → `Lushoo0m/MOD-RECOVERYCONTEXT-CLAUDE` → **Add plugin**.

## Actualizar

En PowerShell:
`claude plugin marketplace update claude-recuperacion`
`claude plugin update recuperacion@claude-recuperacion`
Después cerrá y volvé a abrir Claude.

## Sesiones que ya estaban abiertas

Una sesión abierta antes de instalar el mod no lo carga sola. Pedile a Claude en esa sesión:
«Ejecutá `claude plugin marketplace add Lushoo0m/MOD-RECOVERYCONTEXT-CLAUDE` y
`claude plugin install recuperacion@claude-recuperacion`» y después escribí `/reload-plugins`.
Si no aparece, abrí una sesión nueva.

## Probarlo

1. En PowerShell, entrá a la carpeta de una app (`cd C:\ruta\de\la\app`) y escribí `claude`.
2. Escribí `/checkpoint prueba`. Debe decir dónde guardó y qué quitó. Como no hay issue
   «prueba», tiene que avisar que el rol no tiene issue.
3. Abrí `.claude\recovery\prueba.md` con el Bloc de notas: está el checkpoint con fecha y hora.
4. Escribí `git status`: la carpeta `.claude/recovery` **no** aparece.
5. Pedile algo cualquiera a Claude y después escribí `/limpiar`: tiene que preguntar
   «No hay checkpoint reciente, ¿limpio igual?». Escribí `/limpiar si`.
6. Cerrá y volvé a abrir `claude` en la misma carpeta: aparece el aviso del checkpoint.
7. Escribí `/retomar prueba`: carga el checkpoint y pregunta si sigue con el próximo paso.
8. Borrá la prueba: `Remove-Item .claude\recovery\prueba.md, .claude\recovery\.ultimo-prueba.md`.

## Límites

- La limpieza automática reconoce formatos conocidos de claves y datos; lo personal o
  académico lo revisa Claude. Revisá el aviso «Quitado» antes de seguir.
- «Reciente» significa: checkpoint del rol de este chat hecho después del último mensaje de
  trabajo. Si el chat no sabe su rol (no se usó `/checkpoint <rol>` ni `/retomar <rol>`),
  `/limpiar` siempre pregunta.
- La carpeta `.claude/recovery` va en la raíz del repositorio, aunque abras Claude en una
  subcarpeta.
