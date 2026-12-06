@echo off
REM Actualiza la pagina con los articulos de Depop (Windows).
REM Doble clic para correrlo a mano, o programalo en el Programador de tareas.
cd /d "%~dp0"
node scripts\sync-local.mjs >> sync-log.txt 2>&1
