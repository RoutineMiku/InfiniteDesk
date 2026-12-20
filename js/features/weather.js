/* ============================================================
   Weather — 真实定位 + 联网实时天气
   ------------------------------------------------------------
   以前这个磁贴的温度、城市、逐时预报、三日预报全是写死的字面量，
   看起来像天气，其实一个网络请求都没有。现在改成真数据：

     · 定位   ipwho.is / ipapi.co / ipinfo.io / ip-api.com   IP 定位（依次试，任一家通用）
     · 反查   api.bigdatacloud.net/...      浏览器定位拿到经纬度时反查城市名
     · 天气   api.open-meteo.com/v1/forecast 实时 + 逐时 + 三日
     · 城市   api.open-meteo.com/v1/geocoding 手动选城市时查坐标

   四个接口都免密钥、允许跨域。拿不到数据时明确显示「离线」，
   绝不拿编造的数值冒充实时天气。
   ============================================================ */
(function (global) {
  'use strict';

  const CACHE_KEY = 'infinitedesk.weather.v1';
  const API = {
    /* IP 定位：按顺序试。实测 ipapi.co 在部分网络下会 403，必须有备选。 */
    ip: [
      { url: 'https://ipwho.is/', pick: d => ({ city: d.city, region: d.region, lat: d.latitude, lon: d.longitude }) },
      { url: 'https://ipapi.co/json/', pick: d => ({ city: d.city, region: d.region, lat: d.latitude, lon: d.longitude }) },
      {
        url: 'https://ipinfo.io/json',
        pick: d => {
          const loc = String(d.loc || '').split(',');
          return { city: d.city, region: d.region, lat: parseFloat(loc[0]), lon: parseFloat(loc[1]) };
        }
      },
      { url: 'http://ip-api.com/json/', pick: d => ({ city: d.city, region: d.regionName, lat: d.lat, lon: d.lon }) }
    ],
    reverse: 'https://api.bigdatacloud.net/data/reverse-geocode-client',
    forecast: 'https://api.open-meteo.com/v1/forecast',
    geocode: 'https://api.open-meteo.com/v1/geocoding'
  };

  /* WMO 天气代码 → 中文描述 */
  const WMO = {
    0: ['晴', 'sun'], 1: ['晴间多云', 'sun'], 2: ['多云', 'cloud'], 3: ['阴', 'cloud'],
    45: ['雾', 'cloud'], 48: ['雾凇', 'cloud'],
    51: ['毛毛雨', 'rain'], 53: ['毛毛雨', 'rain'], 55: ['毛毛雨', 'rain'],
    56: ['冻毛毛雨', 'rain'], 57: ['冻毛毛雨', 'rain'],
    61: ['小雨', 'rain'], 63: ['中雨', 'rain'], 65: ['大雨', 'rain'],
    66: ['冻雨', 'rain'], 67: ['强冻雨', 'rain'],
    71: ['小雪', 'snow'], 73: ['中雪', 'snow'], 75: ['大雪', 'snow'], 77: ['米雪', 'snow'],
    80: ['阵雨', 'rain'], 81: ['强阵雨', 'rain'], 82: ['暴雨', 'rain'],
    85: ['阵雪', 'snow'], 86: ['强阵雪', 'snow'],
    95: ['雷阵雨', 'storm'], 96: ['雷阵雨伴冰雹', 'storm'], 99: ['强雷阵雨伴冰雹', 'storm']
  };

  const wmoText = c => (WMO[c] || ['—', 'cloud']);
  const wmoIcon = c => {
    const k = wmoText(c)[1];
    return { sun: '#i-sun', cloud: '#i-cloud', rain: '#i-rain', snow: '#i-snow', storm: '#i-storm' }[k] || '#i-cloud';
  };

  const State = {
    city: '', lat: null, lon: null,
    temp: null, feels: null, code: null, isDay: true,
    hourly: [], daily: [],
    source: 'none',        // live | manual | offline
    updatedAt: 0,
    error: ''
  };

  let inflight = null;
  let timer = null;

  const listeners = [];
  /* 返回解绑函数：磁贴每重绘一次就会重新订阅一次，
     不提供解绑就会越挂越多，一次数据变化触发 N 次重绘。 */
  const onChange = fn => {
    listeners.push(fn);
    return () => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  };
  const emit = () => { listeners.slice().forEach(f => { try { f(State); } catch (e) { /* 忽略 */ } }); };

  /* ---------- 持久化（只存城市名与坐标，天气数据每次现取） ---------- */
  function savePrefs() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        city: State.city, lat: State.lat, lon: State.lon,
        wCity: (Store.state.settings || {}).wCity || ''
      }));
    } catch (e) { /* 忽略 */ }
  }
  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (raw.wCity) State.manualCity = raw.wCity;
        if (raw.city) State.city = raw.city;
        if (typeof raw.lat === 'number') State.lat = raw.lat;
        if (typeof raw.lon === 'number') State.lon = raw.lon;
      }
    } catch (e) { /* 忽略 */ }
  }
  State.manualCity = '';

  /* ---------- 网络 ---------- */
  async function fetchJson(url, timeout = 9000) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = setTimeout(() => { if (ctl) ctl.abort(); }, timeout);
    try {
      const r = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  }

  /* 界面语言 → 地理接口的语言参数（天气地点要跟界面语言一致） */
  const geoLang = () => (global.I18N && I18N.lang() === 'en-US') ? 'en' : 'zh';

  /* 按坐标反查城市名，返回界面语言对应的名字（深圳市 / Shenzhen） */
  async function localizedCity(lat, lon) {
    try {
      const rv = await fetchJson(API.reverse + '?latitude=' + lat + '&longitude=' + lon +
        '&localityLanguage=' + geoLang(), 6000);
      return (rv && (rv.city || rv.locality || rv.principalSubdivision)) || '';
    } catch (e) { return ''; }
  }

  /* 手动城市优先：拿它的坐标；否则自动定位 */
  async function locate() {
    const s = Store.state.settings || {};
    const manual = s.wCity || State.manualCity;
    if (manual) {
      try {
        const g = await fetchJson(API.geocode + '?name=' + encodeURIComponent(manual) + '&count=1&language=' + geoLang() + '&format=json');
        const r = g && g.results && g.results[0];
        if (r) {
          State.city = r.name || manual;
          State.lat = r.latitude; State.lon = r.longitude;
          State.source = 'manual';
          return true;
        }
      } catch (e) { /* 落到自动定位 */ }
    }
    /* 自动：先试 IP 定位（桌面端最稳）——多 provider 依次试，谁通用谁 */
    for (const p of API.ip) {
      try {
        const d = await fetchJson(p.url, 6000);
        const v = p.pick(d || {});
        if (v && typeof v.lat === 'number' && !isNaN(v.lat) && typeof v.lon === 'number' && !isNaN(v.lon)) {
          const same = (State.lat === v.lat && State.lon === v.lon);
          State.lat = v.lat; State.lon = v.lon;
          State.source = 'live';
          /* 坐标跟上次一模一样 → 城市名也不会变，不必再反查一次（省一次联网） */
          if (same && State.city) return true;
          /* 城市名按界面语言取：IP 定位接口给的是英文（Shenzhen），
             反查接口按 localityLanguage 返回 深圳市 / Shenzhen —— 显示哪个取决于界面语言。 */
          const loc = await localizedCity(State.lat, State.lon);
          State.city = loc || v.city || v.region || '';
          if (!State.city) State.city = (geoLang() === 'en') ? 'Current location' : '当前位置';
          return true;
        }
      } catch (e) { /* 试下一家 */ }
    }
    /* 浏览器定位 */
    if (global.navigator && navigator.geolocation) {
      try {
        const pos = await new Promise((res, rej) => {
          const to = setTimeout(() => rej(new Error('geo-timeout')), 8000);
          navigator.geolocation.getCurrentPosition(
            p => { clearTimeout(to); res(p); },
            e => { clearTimeout(to); rej(e); },
            { timeout: 7000, maximumAge: 600000 }
          );
        });
        State.lat = pos.coords.latitude; State.lon = pos.coords.longitude;
        State.city = await localizedCity(State.lat, State.lon);
        if (!State.city) State.city = (geoLang() === 'en') ? 'Current location' : '当前位置';
        State.source = 'live';
        return true;
      } catch (e) { /* 定位失败 */ }
    }
    return false;
  }

  async function fetchWeather() {
    if (typeof State.lat !== 'number' || typeof State.lon !== 'number') return false;
    const url = API.forecast +
      '?latitude=' + State.lat + '&longitude=' + State.lon +
      '&current=temperature_2m,apparent_temperature,is_day,weather_code' +
      '&hourly=temperature_2m,weather_code&forecast_days=4&timezone=auto' +
      /* 三日预报：daily 这段以前根本没请求，所以 d.daily 一直是 undefined，
         磁贴上的「今天/明天」永远显示 --/-- */
      '&daily=temperature_2m_max,temperature_2m_min,weather_code,sunrise,sunset';
    const d = await fetchJson(url);
    if (!d || !d.current) return false;
    State.temp = d.current.temperature_2m;
    State.feels = d.current.apparent_temperature;
    State.code = d.current.weather_code;
    State.isDay = d.current.is_day === 1;

    /* 逐时：取「现在」起的 5 个整点 */
    const h = d.hourly || {};
    const times = h.time || [];
    const temps = h.temperature_2m || [];
    const codes = h.weather_code || [];
    const nowIdx = (() => {
      const now = Date.now();
      let best = 0, bestDiff = Infinity;
      for (let i = 0; i < times.length; i++) {
        const t = new Date(times[i]).getTime();
        const diff = Math.abs(t - now);
        if (diff < bestDiff) { bestDiff = diff; best = i; }
      }
      return best;
    })();
    State.hourly = [];
    for (let i = nowIdx; i < Math.min(nowIdx + 6, times.length); i++) {
      const dt = new Date(times[i]);
      State.hourly.push({
        hour: dt.getHours(),
        temp: temps[i],
        code: codes[i]
      });
    }

    /* 三日 */
    const dd = d.daily || {};
    const dTimes = dd.time || [];
    State.daily = [];
    for (let i = 0; i < Math.min(3, dTimes.length); i++) {
      State.daily.push({
        date: dTimes[i],
        code: (dd.weather_code || [])[i],
        max: (dd.temperature_2m_max || [])[i],
        min: (dd.temperature_2m_min || [])[i]
      });
    }
    return true;
  }

  async function refresh() {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const located = await locate();
        /* 定位服务全挂但上次记住过坐标时，仍然按上次位置取真天气 */
        const haveCoords = typeof State.lat === 'number' && typeof State.lon === 'number';
        if (located || haveCoords) {
          try {
            await fetchWeather();
            State.source = State.source === 'manual' ? 'manual' : 'live';
            State.error = '';
          } catch (e) {
            State.error = '天气获取失败';
            if (!located) State.source = 'offline';
          }
        } else {
          State.source = 'offline';
          State.error = '无法定位';
        }
        State.updatedAt = Date.now();
        savePrefs();
      } catch (e) {
        State.source = 'offline';
        State.error = String(e && e.message || e);
      } finally {
        inflight = null;
      }
      emit();
      return State;
    })();
    return inflight;
  }

  /* 天气只有磁贴（或小组件板）要显示的时候才值得去取。
     独立功能窗格里没有磁贴（磁贴容器是空的），在那里联网定位纯属白费。 */
  function wanted() {
    const F = global.WidgetFeed;
    if (F && typeof F.isActive === 'function' && F.isActive()) return true;
    let all = null;
    try { all = document.querySelectorAll('#tiles .tile[data-type="weather"]'); }
    catch (e) { return false; }
    for (let i = 0; i < all.length; i++) {
      if (all[i] && all[i].isConnected) return true;
    }
    return false;
  }

  function start(intervalMs) {
    if (timer) { clearInterval(timer); timer = null; }
    refresh();
    const every = intervalMs || 10 * 60 * 1000;
    /* 窗口看不见时把表停掉（原来只是跳过这一次，表还在），
       重新可见时再挂回去 —— 天气十分钟才刷一次，省的是唤醒不是数据。 */
    const arm = () => {
      if (timer) { clearInterval(timer); timer = null; }
      if (document.hidden) return;
      timer = setInterval(() => {
        if (document.hidden) { arm(); return; }
        if (!wanted()) return;
        refresh();
      }, every);
    };
    arm();
    document.addEventListener('visibilitychange', arm);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  loadPrefs();

  const Weather = {
    state: State,
    onChange,
    refresh,
    start,
    stop,
    wmoText, wmoIcon,
    /** 手动设定城市（传空串恢复自动定位） */
    async setCity(name) {
      const s = Store.state.settings;
      s.wCity = name || '';
      State.manualCity = name || '';
      Store.save();
      await refresh();
    },
    unit() { return (Store.state.settings || {}).wUnit === 'F' ? 'F' : 'C'; },
    conv(c) {
      if (c == null) return null;
      return this.unit() === 'F' ? Math.round(c * 9 / 5 + 32) : Math.round(c);
    },
    text() { return State.code == null ? '—' : wmoText(State.code)[0]; }
  };

  global.Weather = Weather;
})(window);
