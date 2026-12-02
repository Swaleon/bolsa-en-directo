# Mr. Market (Bolsa en directo)

App para seguir los mercados bursátiles en tiempo casi real, para Android (Capacitor) y escritorio (Electron).

**[Descargar el APK](../../releases/latest)**

<p align="center">
  <img src="docs/screenshots/mercados.png" alt="Mercados: índices por región con minigráficos" width="240">
  <img src="docs/screenshots/graficos.png" alt="Gráficos: índices con rangos de 1 día a máximo y volumen" width="240">
  <img src="docs/screenshots/inversiones.png" alt="Inversiones: carteras de prueba en varias divisas con ganancias y comisiones" width="240">
</p>

- Índices y valores por región (América, Europa, Asia-Pacífico) y criptomonedas, con minigráficos.
- Gráficos de línea y velas con volumen, de 1 día a máximo histórico, en vista de una, dos o tres columnas.
- Listas de seguimiento y favoritos.
- Varias carteras en distintas divisas con conversión a la tuya: ganancia latente y realizada, comisiones y custodia.
- Alertas de precio con notificaciones.
- Una sola base de código web (`www/`) para Android y escritorio.

## Uso

```bash
npm ci
npm start              # escritorio (Electron)
npx cap sync android   # Android; el APK lo compila GitHub Actions (.github/workflows/apk.yml)
```

## Fuente de datos

Las cotizaciones se obtienen de endpoints públicos **no oficiales** de Yahoo Finance. Este proyecto no está afiliado
ni respaldado por Yahoo; es un proyecto personal y educativo, y los datos pueden tener retraso o errores. No es
asesoramiento financiero.

## Licencia

Código bajo licencia [MIT](LICENSE). Los gráficos usan
[TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0).
