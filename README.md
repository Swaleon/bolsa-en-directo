# Mr. Market (Bolsa en directo)

App para seguir los mercados bursátiles en tiempo casi real, para Android (Capacitor) y escritorio (Electron).

- Índices y valores por región (EE. UU., Europa, Asia) con gráficos de velas.
- Listas de seguimiento, cartera y alertas de precio con notificaciones.
- Una sola base de código web (`www/`) para Android y escritorio.

## Uso

```bash
npm ci
npm start              # escritorio (Electron)
npx cap sync android   # Android; el APK lo compila GitHub Actions (.github/workflows/apk.yml)
```

El APK de cada versión está en [Releases](../../releases).

## Fuente de datos

Las cotizaciones se obtienen de endpoints públicos **no oficiales** de Yahoo Finance. Este proyecto no está afiliado
ni respaldado por Yahoo; es un proyecto personal y educativo, y los datos pueden tener retraso o errores. No es
asesoramiento financiero.

## Licencia

Código bajo licencia [MIT](LICENSE). Los gráficos usan
[TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0).
