export type BrowserGeo = {
  latitude: number;
  longitude: number;
};

export function requestBrowserLocation() {
  return new Promise<BrowserGeo>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Location is not available in this browser"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      () => reject(new Error("Location permission was denied or unavailable")),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  });
}

export function appendGeoParams(
  params: URLSearchParams,
  geo: { latitude?: number | null; longitude?: number | null; radiusMiles?: number | null },
) {
  if (geo.latitude != null && geo.longitude != null) {
    params.set("lat", String(geo.latitude));
    params.set("lng", String(geo.longitude));
    if (geo.radiusMiles) params.set("radiusMiles", String(geo.radiusMiles));
  }
  return params;
}
