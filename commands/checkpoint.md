---
description: Guarda el estado del chat (rol) en .claude/recovery/<rol>.md y como comentario en su issue de checkpoints
argument-hint: "[rol]"
allowed-tools: Bash(gh issue list:*), Bash(gh issue comment:*), Bash(gh repo view:*), Bash(git status:*), Bash(git log:*), Bash(git branch:*), Bash(git rev-parse:*), mcp__recuperacion__guardar_checkpoint
---

# /checkpoint

Rol pedido: `$ARGUMENTS`

0. **Harness.** Si este repositorio tiene `skills/harness-checkpoint/SKILL.md`, seguí esa
   skill y no sigas con estos pasos.
1. **Rol.** Usá el rol pedido. Si está vacío, usá el rol de este chat (el que ya se usó en
   `/checkpoint` o `/retomar`). Si no lo sabés, preguntalo y no sigas. Escribilo en
   minúsculas con guiones (`lider-finanzas`).
   El rol debe cumplir `^[a-z0-9][a-z0-9-]{0,63}$` (sin espacios, comillas, barras ni
   puntos); si no, preguntá cuál es y no sigas.
2. **Issue.** Ejecutá
   `gh issue list --label checkpoints --state open --search "<rol> in:title" --json number,title,url`
   y quedate solo con los issues cuyo título termine exactamente en `· <rol>` o `- <rol>`
   (así `qa` no toma `qa-seguridad`).
   - Si no hay ninguno: **no lo crees**. Seguí solo con el archivo local y, al final, avisá:
     «El rol <rol> no tiene issue de checkpoints en <repo>».
   - Si hay más de uno: preguntá cuál y esperá.
3. **Datos de Git:** rama actual, últimos commits propios (SHA corto y título), archivos
   modificados (`git status --short`). No copies salidas largas.
4. **Escribí el checkpoint** en Markdown, corto, con este orden:

   ```
   <rol> · <id de sesión si lo sabés> · Claude · checkpoint · <tarea> · <SHA corto>

   **Objetivo:** …
   **Decisiones tomadas:** … (quién decidió y cuándo)
   **Hecho:** … (con enlaces a PR, issue o commit)
   **Falta:** …
   **Próximo paso:** una sola acción concreta
   **Archivos:** …
   **Ramas y commits:** …
   **No verificado / bloqueos:** …
   ```

5. **Revisión de privacidad, antes de guardar.** Quitá todo lo que sea:
   claves, tokens, contraseñas o URLs con credenciales; datos personales (nombres de
   terceros, emails, teléfonos, direcciones, salud, finanzas personales, documentos);
   material académico o personal de Luis (trabajos, notas, exámenes, temas privados).
   Reemplazá cada cosa por una descripción neutra («[dato personal quitado]»). Anotá qué
   quitaste.
6. **Guardar.** Llamá a `mcp__recuperacion__guardar_checkpoint` con `rol` y `markdown`. La
   herramienta hace una segunda pasada automática contra secretos, agrega la entrada con
   fecha y hora al archivo local y deja el texto limpio en la ruta `texto_para_github`.
7. **Publicar** (solo si hay issue): `gh issue comment <n> --body-file <texto_para_github>`.
   Publicá exactamente ese archivo; no lo edites a mano.
8. **Responder a Luis**, breve:
   - enlace al comentario (o el aviso de que no hay issue);
   - «Quitado:» con lo que sacaste vos y lo que sacó la herramienta, o «nada».
