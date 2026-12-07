/**
 * Vestia v4.1 - Weather & Geolocation Module
 * Usa Geolocation API del browser + Open-Meteo (gratuito, senza API key).
 * Fornisce meteo live e previsioni per alimentare il motore outfit.
 */

export class WeatherService {
  constructor(options = {}) {
    this.apiUrl = options.apiUrl || "https://api.open-meteo.com/v1/forecast";
    this.units = options.units || "metric";
    this.timezone = options.timezone || "auto";
  }

  // --- geolocalizzazione ---
  getCurrentPosition(options = {}) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocalizzazione non supportata dal browser"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        pos => resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        }),
        err => reject(err),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000, ...options }
      );
    });
  }

  // --- previsioni ---
  async getForecast({ latitude, longitude, days = 7 } = {}) {
    const url = new URL(this.apiUrl);
    url.searchParams.set("latitude", latitude);
    url.searchParams.set("longitude", longitude);
    url.searchParams.set("daily", [
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_probability_max",
      "wind_speed_10m_max",
      "uv_index_max",
      "relative_humidity_2m_mean"
    ].join(","));
    url.searchParams.set("timezone", this.timezone);
    url.searchParams.set("forecast_days", days);

    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`Open-Meteo error: ${res.status}`);
    const data = await res.json();
    return this._normalize(data);
  }

  _normalize(data) {
    const d = data.daily || {};
    const dates = d.time || [];
    return dates.map((date, i) => ({
      date,
      tempMax: d.temperature_2m_max?.[i],
      tempMin: d.temperature_2m_min?.[i],
      tempC: d.temperature_2m_max?.[i] != null && d.temperature_2m_min?.[i] != null
        ? Number(((d.temperature_2m_max[i] + d.temperature_2m_min[i]) / 2).toFixed(1))
        : null,
      windKmh: d.wind_speed_10m_max?.[i],
      rainProb: d.precipitation_probability_max?.[i],
      uvIndex: d.uv_index_max?.[i],
      humidity: d.relative_humidity_2m_mean?.[i],
      precipMm: null,
      sunny: (d.uv_index_max?.[i] ?? 0) >= 3
    }));
  }

  // --- helper: posizione + meteo in una chiamata ---
  async getWeatherForCurrentLocation(days = 7) {
    const pos = await this.getCurrentPosition();
    const forecast = await this.getForecast({ latitude: pos.latitude, longitude: pos.longitude, days });
    return { position: pos, forecast };
  }
}

export default WeatherService;
