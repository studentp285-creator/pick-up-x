import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import welcomeBackground from "./lusaka-bus.jpg";
import "./styles.css";

const api = async (path, options = {}) => {
  const token = localStorage.getItem("pux_token");
  let response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers }
    });
  } catch {
    throw new Error("The Pick Up X API is unavailable. Configure DATABASE_URL and start the backend.");
  }
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The Pick Up X API is unavailable. Configure DATABASE_URL and start the backend.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The Pick Up X API returned an invalid response.");
  }
  if (!response.ok) {
    const error = new Error(data.error || "Request failed");
    error.status = response.status;
    throw error;
  }
  return data;
};

const Icon = ({ name, size = 18 }) => {
  const paths = {
    grid: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
    map: "M3 6l5-3 8 3 5-3v15l-5 3-8-3-5 3zm5-3v15m8-12v15",
    bus: "M6 3h12a2 2 0 012 2v11H4V5a2 2 0 012-2zm-2 13h16v3H4zm3-9h10M7 20v2m10-2v2M7 12h.01M17 12h.01",
    route: "M5 20a3 3 0 110-6 3 3 0 010 6zm14-10a3 3 0 110-6 3 3 0 010 6zM8 17h3a4 4 0 004-4V9",
    users: "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2m7-10a4 4 0 100-8 4 4 0 000 8zm13 10v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75",
    wallet: "M3 6h18v14H3zm0-3h15v3M16 12h5m-5 0a2 2 0 100 4h5v-4",
    chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
    report: "M12 9v4m0 4h.01M10.3 3.5L2.7 17a2 2 0 001.7 3h15.2a2 2 0 001.7-3L13.7 3.5a2 2 0 00-3.4 0z",
    bell: "M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-4 13h-4",
    search: "M21 21l-4.35-4.35M19 11a8 8 0 11-16 0 8 8 0 0116 0",
    pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1116 0zm-8 3a3 3 0 100-6 3 3 0 000 6",
    user: "M20 21a8 8 0 00-16 0m12-13a4 4 0 11-8 0 4 4 0 018 0",
    settings: "M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zm7-3.5l2-1-2-3-2 1a7 7 0 00-2-1l-.5-2h-4L10 8a7 7 0 00-2 1l-2-1-2 3 2 1a7 7 0 000 2l-2 1 2 3 2-1a7 7 0 002 1l.5 2h4l.5-2a7 7 0 002-1l2 1 2-3-2-1a7 7 0 000-2z",
    logout: "M10 17l5-5-5-5m5 5H3m12-9h6v18h-6",
    sos: "M12 4v16M4 12h16",
    star: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z",
    bag: "M6 7h12l2 13H4zm3 0V5a3 3 0 016 0v2",
    phone: "M22 16.92v3a2 2 0 01-2.18 2 19.8 19.8 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.8 19.8 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72c.12.9.32 1.78.6 2.63a2 2 0 01-.45 2.11L8 9.73a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.85.28 1.73.48 2.63.6A2 2 0 0122 16.92z"
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.grid}/></svg>;
};

function useApiData(path, initialData) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    if (!path) {
      setLoading(false);
      return;
    }
    try {
      const nextData = await api(path);
      setData(nextData);
      setError("");
      return nextData;
    } catch (requestError) {
      setError(requestError.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    refresh();
    return undefined;
  }, [refresh]);

  return { data, setData, loading, error, refresh };
}

const hasFreshLocation = (record, maxAge = 120000) => {
  const updatedAt = Date.parse(record?.locationUpdatedAt || "");
  const age = Date.now() - updatedAt;
  const lat = Number(record?.lat);
  const lng = Number(record?.lng);
  return Number.isFinite(updatedAt) && age >= 0 && age <= maxAge &&
    Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lng) && lng >= -180 && lng <= 180;
};
const distanceKm = (first, second) => {
  if (!first || !second) return null;
  const lat1 = Number(first.lat);
  const lng1 = Number(first.lng);
  const lat2 = Number(second.lat);
  const lng2 = Number(second.lng);
  if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return null;
  const radians = value => value * Math.PI / 180;
  const deltaLat = radians(lat2 - lat1);
  const deltaLng = radians(lng2 - lng1);
  const arc = Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
};

function Logo({ compact = false }) {
  return <div className="logo"><div className="logoMark"><span /></div>{!compact && <div><strong>PICK UP</strong><b>X</b></div>}</div>;
}

function Sidebar({ role, page, setPage, onSignOut }) {
  const passenger = [
    ["Live routes", "grid"], ["Track a bus", "map"], ["Nearby stops", "pin"], ["My journeys", "route"], ["Notifications", "bell"]
  ];
  const driver = [
    ["Overview", "grid"], ["My route", "route"], ["Passengers", "users"], ["Bus status", "bus"], ["Verification", "user"], ["Subscription", "wallet"], ["Ratings", "star"]
  ];
  const admin = [
    ["Dashboard", "grid"], ["Users", "users"], ["Drivers", "bus"], ["Subscriptions", "wallet"], ["Routes", "route"], ["Payments", "chart"], ["Reports", "report"], ["Announcements", "bell"]
  ];
  const items = role === "passenger" ? passenger : role === "driver" ? driver : admin;
  return <aside className="sidebar">
    <Logo />
    <nav>{items.map(([label, icon]) => <button key={label} className={page === label ? "active" : ""} onClick={() => setPage(label)}><Icon name={icon}/><span>{label}</span></button>)}</nav>
    <div className="sidebarBottom">
      <button onClick={() => setPage("Support")}><Icon name="phone"/><span>Support & SOS</span></button>
      <button onClick={() => setPage("Settings")}><Icon name="settings"/><span>Settings</span></button>
      <button onClick={onSignOut}><Icon name="logout"/><span>Sign out</span></button>
    </div>
  </aside>;
}

function Topbar({ user, role, page, setPage }) {
  const initials = user?.name?.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "?";
  return <header className="topbar">
    <div><p className="eyebrow">{role === "passenger" ? "PASSENGER PORTAL" : role === "driver" ? "DRIVER WORKSPACE" : "ADMINISTRATION"}</p><h1>{page}</h1></div>
    <div className="topActions">
      <button className="iconButton" aria-label="View notifications" onClick={() => setPage(role === "admin" ? "Announcements" : "Notifications")}><Icon name="bell"/></button>
      <div className="avatar" title={user?.name || "Signed in"} aria-label={`Signed in as ${user?.name || "user"}`}>{initials}<span /></div>
    </div>
  </header>;
}

function BusMap({ compact = false, buses = [], locateOnLoad = true, onUserLocation }) {
  const mapElement = useRef(null);
  const mapInstance = useRef(null);
  const destinationMarker = useRef(null);
  const userMarker = useRef(null);
  const searchController = useRef(null);
  const locationWatch = useRef(null);
  const locationRequestId = useRef(0);
  const onUserLocationRef = useRef(onUserLocation);
  const [mapReady, setMapReady] = useState(false);
  const [mapMessage, setMapMessage] = useState("");
  const [destination, setDestination] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const lusakaCenter = [28.2833, -15.4167];

  const locateUser = useCallback(() => {
    if (!navigator.geolocation) {
      setMapMessage("Location is not available in this browser.");
      return;
    }

    const requestId = ++locationRequestId.current;
    if (locationWatch.current !== null) {
      navigator.geolocation.clearWatch(locationWatch.current);
      locationWatch.current = null;
    }

    setMapMessage("Finding your location…");
    let fallbackStarted = false;
    const isCurrentRequest = () => requestId === locationRequestId.current && Boolean(mapInstance.current);
    const handlePosition = ({ coords, timestamp }) => {
      if (!isCurrentRequest()) return;
      if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
        setMapMessage("The browser returned an invalid location. Check your device location settings.");
        return;
      }
      if (!Number.isFinite(timestamp) || timestamp < Date.now() - 5 * 60 * 1000) {
        setMapMessage("The browser returned a stale location. Turn location services on and press the pin button again.");
        return;
      }
      const accuracy = Number(coords.accuracy);
      if (!Number.isFinite(accuracy) || accuracy < 0) {
        setMapMessage("The browser returned a location without valid accuracy data.");
        return;
      }
      if (accuracy > 5000) {
        setMapMessage(`Device location is too approximate (${Math.round(accuracy / 1000)} km) to use. Check device location services and try again.`);
        return;
      }
      const coordinates = [coords.longitude, coords.latitude];
      mapInstance.current.flyTo({ center: coordinates, zoom: 15 });
      userMarker.current?.setLngLat(coordinates).addTo(mapInstance.current);
      setDestination("Your location");
      if (accuracy > 100) {
        setMapMessage(`Location accuracy is approximately ${Math.round(accuracy)} m.`);
      } else {
        setMapMessage("");
      }
      onUserLocationRef.current?.({ lat: coords.latitude, lng: coords.longitude, accuracy, timestamp });
    };
    const handleError = error => {
      if (!isCurrentRequest()) return;
      if (!fallbackStarted && (error.code === 2 || error.code === 3)) {
        fallbackStarted = true;
        if (locationWatch.current !== null) navigator.geolocation.clearWatch(locationWatch.current);
        setMapMessage("High-accuracy location is unavailable. Trying the device’s available location method…");
        locationWatch.current = navigator.geolocation.watchPosition(handlePosition, handleError, {
          enableHighAccuracy: false,
          timeout: 60000,
          maximumAge: 0
        });
        return;
      }
      if (error.code === 1) setMapMessage("Location permission was denied. Allow location access in your browser and try again.");
      else if (error.code === 2) setMapMessage("Your location could not be determined. Check your device location settings.");
      else setMapMessage("Location request timed out. Please try again.");
    };
    locationWatch.current = navigator.geolocation.watchPosition(handlePosition, handleError, {
      enableHighAccuracy: true,
      timeout: 30000,
      maximumAge: 0
    });
  }, []);

  useEffect(() => {
    onUserLocationRef.current = onUserLocation;
  }, [onUserLocation]);

  useEffect(() => {
    let cancelled = false;
    let map;
    setMapReady(false);
    setMapMessage("Loading OpenFreeMap…");
    Promise.all([
      import("maplibre-gl"),
      import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
      import("maplibre-gl/dist/maplibre-gl.css")
    ]).then(([mapLibre, workerUrl]) => {
      if (cancelled || !mapElement.current) return;
      mapLibre.setWorkerUrl(workerUrl.default);
      let loaded = false;
      map = new mapLibre.Map({
        container: mapElement.current,
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: lusakaCenter,
        zoom: 12,
        attributionControl: true
      });
      mapInstance.current = map;
      destinationMarker.current = new mapLibre.Marker({ color: "#78c948" });
      userMarker.current = new mapLibre.Marker({ color: "#4285f4" });
      map.once("load", () => {
        loaded = true;
        map.addSource("pux-buses", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] }
        });
        map.addLayer({
          id: "pux-buses",
          type: "circle",
          source: "pux-buses",
          paint: {
            "circle-radius": 7,
            "circle-color": "#78c948",
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff"
          }
        });
        setMapReady(true);
        if (locateOnLoad) locateUser();
      });
      map.on("error", () => {
        if (!loaded) setMapMessage("The map could not load. Check your internet connection and try again.");
      });
    }).catch(() => {
      if (!cancelled) setMapMessage("The map could not be initialized. Check your connection and try again.");
    });

    return () => {
      cancelled = true;
      searchController.current?.abort();
      if (locationWatch.current !== null) {
        navigator.geolocation.clearWatch(locationWatch.current);
        locationWatch.current = null;
      }
      map?.remove();
      mapInstance.current = null;
      destinationMarker.current = null;
      userMarker.current = null;
    };
  }, [locateOnLoad, locateUser]);

  useEffect(() => {
    const source = mapInstance.current?.getSource("pux-buses");
    if (!source) return;
    source.setData({
      type: "FeatureCollection",
      features: buses.filter(bus => Number.isFinite(Number(bus.lat)) && Number.isFinite(Number(bus.lng))).map(bus => ({
        type: "Feature",
        properties: { id: bus.id },
        geometry: { type: "Point", coordinates: [Number(bus.lng), Number(bus.lat)] }
      }))
    });
  }, [buses, mapReady]);

  const searchDestination = async event => {
    event.preventDefault();
    const query = searchQuery.trim();
    if (query.length < 2) {
      setMapMessage("Search text must be between 2 and 120 characters.");
      return;
    }
    if (query.length > 120) {
      setMapMessage("Search text must be between 2 and 120 characters.");
      return;
    }

    if (searching) return;
    const controller = new AbortController();
    searchController.current = controller;
    setSearching(true);
    setMapMessage("Searching destinations in Zambia…");
    try {
      const result = await api(`/map/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
      if (controller.signal.aborted || !mapInstance.current) return;
      if (!result.place) {
        setMapMessage("No destination found in Zambia. Try a nearby place name.");
        return;
      }
      const coordinates = [result.place.lng, result.place.lat];
      mapInstance.current.flyTo({ center: coordinates, zoom: 15 });
      destinationMarker.current?.setLngLat(coordinates).addTo(mapInstance.current);
      setDestination(result.place.name.split(",")[0]);
      setMapMessage("");
    } catch (error) {
      if (!controller.signal.aborted) {
        setMapMessage(error.message || "Destination search is temporarily unavailable.");
      }
    } finally {
      if (!controller.signal.aborted) setSearching(false);
      if (searchController.current === controller) searchController.current = null;
    }
  };

  return <div className={`mapCard ${compact ? "compact" : ""} ${mapReady ? "mapLoaded" : ""}`}>
    <div className="mapToolbar">
      <form className="mapSearch" onSubmit={searchDestination}>
        <Icon name="search"/>
        <input className="mapSearchInput" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Search in Zambia" aria-label="Search destination in Zambia" maxLength={120} disabled={!mapReady || searching}/>
        <button className="mapSearchSubmit" type="submit" aria-label="Search destination" disabled={!mapReady || searching}><Icon name="search" size={15}/></button>
      </form>
      <button className="locateButton" aria-label="Show my current location" title="Show my current location" disabled={!mapReady} onClick={locateUser}><Icon name="pin"/></button>
    </div>
    <div className="mapCanvas">
      <div ref={mapElement} className={`openMap ${mapReady ? "" : "mapHidden"}`} aria-label="OpenStreetMap centred on Lusaka" />
      {!mapReady && <div className="mapLoading" role="status">Loading live map…</div>}
      {mapMessage && <div className="mapNotice" role="status">{mapMessage}</div>}
      <div className="routeInfo"><span className={`mapStatusDot ${mapReady ? "ready" : ""}`}/>{mapReady ? "OpenStreetMap · Lusaka" : "Map" }<strong>{mapReady ? destination || "Zambia" : "Loading…"}</strong></div>
    </div>
  </div>;
}

function PassengerDashboard({ setPage }) {
  const routeData = useApiData("/routes", []);
  const busData = useApiData("/buses", []);
  const waitingData = useApiData("/waiting", []);
  const [selectedRouteId, setSelectedRouteId] = useState("");
  const [selectedStop, setSelectedStop] = useState("");
  const [location, setLocation] = useState(null);
  const [actionError, setActionError] = useState("");
  const selected = routeData.data.find(route => route.id === selectedRouteId) || routeData.data[0];
  const liveBuses = busData.data.filter(bus => hasFreshLocation(bus));
  const routeBuses = selected ? liveBuses.filter(bus => bus.routeId === selected.id) : [];
  const activeRequest = waitingData.data.find(item => item.status === "Waiting");

  useEffect(() => {
    if (!selectedRouteId && routeData.data.length) setSelectedRouteId(routeData.data[0].id);
  }, [routeData.data, selectedRouteId]);

  useEffect(() => {
    if (selected?.stops?.length && !selected.stops.includes(selectedStop)) setSelectedStop(selected.stops[0]);
  }, [selected, selectedStop]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      busData.refresh();
      waitingData.refresh();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [busData.refresh, waitingData.refresh]);

  const toggleQueue = async () => {
    setActionError("");
    try {
      if (activeRequest) {
        await api(`/waiting/${encodeURIComponent(activeRequest.id)}`, { method: "PATCH", body: JSON.stringify({ status: "Cancelled" }) });
      } else {
        if (!selected || !selectedStop) throw new Error("Choose a route and pickup stop first.");
        if (!location) throw new Error("Allow location access so nearby drivers can find your pickup point.");
        if (Number.isFinite(location.timestamp) && location.timestamp < Date.now() - 5 * 60 * 1000) {
          throw new Error("Your location is stale. Press the pin button to refresh it.");
        }
        if (Number.isFinite(location.accuracy) && location.accuracy > 5000) {
          throw new Error("Your location is too approximate to join the pickup queue. Check browser and device location settings.");
        }
        await api("/waiting", {
          method: "POST",
          body: JSON.stringify({ routeId: selected.id, stop: selectedStop, lat: location.lat, lng: location.lng })
        });
      }
      await waitingData.refresh();
    } catch (error) {
      setActionError(error.message);
    }
  };

  const nearestBus = routeBuses.reduce((nearest, bus) => !nearest || Number(bus.eta) < Number(nearest.eta) ? bus : nearest, null);
  return <div className="passengerLayout">
    <section className="mainColumn">
      <div className="destinationRow">
        <div><label>FROM</label><button className="locationField"><Icon name="pin"/><span>{selected?.from || "Choose a route"}</span></button></div>
        <button className="swapButton">⇅</button>
        <div><label>TO</label><button className="locationField"><Icon name="pin"/><span>{selected?.to || "—"}</span></button></div>
        <button className="findButton" onClick={() => setPage("Track a bus")}>Find buses</button>
      </div>
      <BusMap buses={routeBuses} onUserLocation={setLocation}/>
      <div className="sectionHeading"><div><p className="eyebrow">{selected?.name || "AVAILABLE ROUTES"}</p><h2>Live buses</h2></div><button className="textButton" onClick={() => setPage("Track a bus")}>View all</button></div>
      <div className="busCards">
        {routeBuses.map(bus =>
          <article className="busCard" key={bus.id}><div className="busIcon"><Icon name="bus"/></div><div><div className="busTitle"><strong>{bus.plate}</strong><span className={`statusPill ${bus.full || !bus.accepting ? "pending" : ""}`}>{bus.full ? "Full" : bus.accepting ? "Live" : "Not accepting"}</span></div><p>{bus.driverName || "Driver"}</p></div><div className="eta"><strong>{bus.eta ?? "—"}</strong><span>ETA</span></div></article>
        )}
        {!routeBuses.length && <section className="panel muted">{busData.loading ? "Loading live buses…" : "No drivers are currently sharing a live location on this route."}</section>}
        {busData.error && <div className="errorNote" role="alert">{busData.error}</div>}
      </div>
    </section>
    <aside className="rightColumn">
      <section className="panel routePanel"><div className="panelTitle"><h3>Popular routes</h3><button onClick={() => setPage("Track a bus")}>View map</button></div>
        {routeData.data.map(route => <button key={route.id} className={`routeItem ${selected?.id === route.id ? "active" : ""}`} onClick={() => setSelectedRouteId(route.id)}><div className="routeCode">{route.code}</div><div><strong>{route.name}</strong><span><b>{liveBuses.filter(bus => bus.routeId === route.id).length} live buses</b></span></div><Icon name="route"/></button>)}
        {routeData.error && <div className="errorNote" role="alert">{routeData.error}</div>}
      </section>
      <section className="panel waitPanel"><div className="panelTitle"><h3>Join pickup queue</h3></div><p className="muted">Share your waiting location so nearby drivers can find you.</p>
        <select className="stopSelect" value={selectedStop} onChange={event => setSelectedStop(event.target.value)} disabled={!selected?.stops?.length}>
          {selected?.stops?.map(stop => <option key={stop} value={stop}>{stop}</option>)}
        </select>
        {activeRequest && <p className="muted">Request status: {activeRequest.status} · {activeRequest.stop}</p>}
        <button className={activeRequest ? "joinedButton" : "greenButton"} onClick={toggleQueue} disabled={waitingData.loading || !selected}>{activeRequest ? "Cancel pickup request" : "I’m waiting here"}</button>
        {actionError && <div className="errorNote" role="alert">{actionError}</div>}
        {waitingData.error && <div className="errorNote" role="alert">{waitingData.error}</div>}
      </section>
      <section className="panel arrivalPanel"><div className="arrivalIcon"><Icon name="bell"/></div><div><span>Next live arrival</span><strong>{nearestBus?.eta == null ? "—" : `${nearestBus.eta} min`}</strong><p>{nearestBus ? selected.name : "No live arrival available"}</p></div></section>
    </aside>
  </div>;
}

function DriverVerificationForm({ resource }) {
  const [form, setForm] = useState({
    legalName: "",
    nationalId: "",
    licenseNumber: "",
    licenseExpiry: "",
    vehiclePlate: "",
    vehicleMakeModel: ""
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const details = resource.data.details;

  useEffect(() => {
    if (details) setForm(current => ({ ...current, ...details }));
  }, [details]);

  const submit = async event => {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const result = await api("/me/verification", { method: "POST", body: JSON.stringify(form) });
      resource.setData(result);
      setSuccess("Your verification details were submitted for administrator review.");
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSaving(false);
    }
  };

  return <section className="panel settingsPanel"><h2>Driver verification</h2>
    <p className="muted">Submit your identity and vehicle details. Only you and Pick Up X administrators can view them.</p>
    {resource.data.status === "approved" && <div className="successNote">Your driver profile is verified.</div>}
    {resource.data.status === "pending" && <div className="successNote">Your details are awaiting administrator review.</div>}
    {resource.data.reviewNote && <div className="errorNote">{resource.data.reviewNote}</div>}
    {!resource.data.verified && <form className="verificationForm" onSubmit={submit}>
      <label className="fieldLabel">Legal name</label><input value={form.legalName} onChange={event => setForm({ ...form, legalName: event.target.value })} required maxLength={100}/>
      <label className="fieldLabel">National ID / NRC number</label><input value={form.nationalId} onChange={event => setForm({ ...form, nationalId: event.target.value })} required maxLength={40} autoComplete="off"/>
      <label className="fieldLabel">Driver’s license number</label><input value={form.licenseNumber} onChange={event => setForm({ ...form, licenseNumber: event.target.value })} required maxLength={40} autoComplete="off"/>
      <label className="fieldLabel">License expiry date</label><input type="date" min={new Date().toISOString().slice(0, 10)} value={form.licenseExpiry} onChange={event => setForm({ ...form, licenseExpiry: event.target.value })} required/>
      <label className="fieldLabel">Vehicle registration</label><input value={form.vehiclePlate} onChange={event => setForm({ ...form, vehiclePlate: event.target.value })} required maxLength={32}/>
      <label className="fieldLabel">Vehicle make and model</label><input value={form.vehicleMakeModel} onChange={event => setForm({ ...form, vehicleMakeModel: event.target.value })} required maxLength={100}/>
      <button className="greenButton" type="submit" disabled={saving}>{saving ? "Submitting…" : resource.data.status === "changes_requested" ? "Resubmit details" : "Submit for verification"}</button>
    </form>}
    {error && <div className="errorNote" role="alert">{error}</div>}{success && <div className="successNote">{success}</div>}
  </section>;
}

function DriverDashboard() {
  const verificationData = useApiData("/me/verification", { verified: false, status: "not_submitted", details: null, reviewNote: "" });
  const busData = useApiData(verificationData.data.verified ? "/me/bus" : null, { bus: null });
  const routeData = useApiData("/routes", []);
  const waitingData = useApiData(verificationData.data.verified ? "/waiting" : null, []);
  const [latestLocation, setLatestLocation] = useState(null);
  const [trackingError, setTrackingError] = useState("");
  const [capacityInput, setCapacityInput] = useState("0");
  const [pickupAlerts, setPickupAlerts] = useState([]);
  const [notificationPermission, setNotificationPermission] = useState(() => typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const lastSentAt = useRef(0);
  const seenRequests = useRef({ routeId: null, ids: new Set() });
  const routeBaselinePending = useRef(false);
  const lastRouteId = useRef(null);
  const bus = busData.data.bus;
  const route = routeData.data.find(item => item.id === bus?.routeId);
  const routeRequests = waitingData.data.filter(item => item.routeId === bus?.routeId && item.status === "Waiting");
  const activePickups = waitingData.data.filter(item => item.routeId === bus?.routeId && ["Accepted", "Picked up"].includes(item.status));
  const currentStopIndex = Math.max(0, route?.stops?.indexOf(bus?.currentStop) ?? 0);
  const upcomingStops = (route?.stops || []).slice(currentStopIndex + 1);
  const locationForDistance = latestLocation || (hasFreshLocation(bus) ? bus : null);
  const nearbyRequests = routeRequests.filter(item => {
    const distance = distanceKm(locationForDistance, item);
    return distance !== null && distance <= 2;
  });

  useEffect(() => {
    if (bus && capacityInput !== String(bus.passengersOnboard ?? "0")) {
      setCapacityInput(String(bus.passengersOnboard ?? "0"));
    }
  }, [bus?.passengersOnboard]);

  useEffect(() => {
    if (bus?.routeId && route && lastRouteId.current !== bus.routeId) {
      lastRouteId.current = bus.routeId;
      routeBaselinePending.current = true;
      waitingData.refresh().then(records => {
        if (Array.isArray(records) && lastRouteId.current === bus.routeId) {
          const currentRequests = records.filter(item => item.status === "Waiting");
          seenRequests.current = { routeId: bus.routeId, ids: new Set(currentRequests.map(item => item.id)) };
          setPickupAlerts(currentRequests.filter(item => upcomingStops.includes(item.stop)).slice(0, 5));
          routeBaselinePending.current = false;
        } else if (lastRouteId.current === bus.routeId) {
          routeBaselinePending.current = false;
        }
      });
    }
  }, [bus?.routeId, route?.id, waitingData.refresh]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      busData.refresh();
      waitingData.refresh();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [busData.refresh, waitingData.refresh]);

  useEffect(() => {
    if (!verificationData.data.verified || !bus?.accepting) return undefined;
    if (!navigator.geolocation) {
      setTrackingError("Location is not available in this browser.");
      return undefined;
    }
    const watchId = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
      if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
        setTrackingError("The browser returned an invalid location.");
        return;
      }
      if (!Number.isFinite(timestamp) || timestamp < Date.now() - 5 * 60 * 1000) {
        setTrackingError("The browser returned a stale location. Turn on location services and restart tracking.");
        return;
      }
      const location = { lat: coords.latitude, lng: coords.longitude, accuracy: Number(coords.accuracy) };
      setLatestLocation(location);
      setTrackingError("");
      if (Date.now() - lastSentAt.current < 10000) return;
      lastSentAt.current = Date.now();
      api("/me/bus", { method: "PATCH", body: JSON.stringify(location) })
        .then(updatedBus => {
          busData.setData({ bus: updatedBus });
          setTrackingError("");
        })
        .catch(error => setTrackingError(error.message));
    }, error => {
      if (error.code === 1) setTrackingError("Location permission is required to share your live bus position.");
      else if (error.code === 2) setTrackingError("Your device could not determine the bus location.");
      else setTrackingError("The live location request timed out.");
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    return () => navigator.geolocation.clearWatch(watchId);
  }, [verificationData.data.verified, bus?.id, bus?.accepting, busData.setData]);

  useEffect(() => {
    if (!bus?.routeId || waitingData.loading || routeBaselinePending.current) return;
    if (seenRequests.current.routeId !== bus.routeId) {
      seenRequests.current = { routeId: bus.routeId, ids: new Set(routeRequests.map(item => item.id)) };
      return;
    }
    const newRequests = routeRequests.filter(item => !seenRequests.current.ids.has(item.id));
    routeRequests.forEach(item => seenRequests.current.ids.add(item.id));
    const upcomingRequests = newRequests.filter(item => upcomingStops.includes(item.stop));
    if (!upcomingRequests.length) return;
    setPickupAlerts(current => [...upcomingRequests, ...current].slice(0, 5));
  }, [bus?.routeId, routeRequests, upcomingStops, waitingData.loading]);

  useEffect(() => {
    if (!bus?.routeId || !route || waitingData.loading || routeBaselinePending.current) return;
    const upcoming = routeRequests.filter(item => upcomingStops.includes(item.stop));
    setPickupAlerts(current => {
      const currentIds = new Set(current.map(item => item.id));
      const missing = upcoming.filter(item => !currentIds.has(item.id));
      return missing.length ? [...missing, ...current].slice(0, 5) : current;
    });
  }, [bus?.routeId, bus?.currentStop, route?.id, routeRequests, upcomingStops, waitingData.loading]);

  const updateBus = async changes => {
    setTrackingError("");
    try {
      const updatedBus = await api("/me/bus", { method: "PATCH", body: JSON.stringify(changes) });
      busData.setData({ bus: updatedBus });
      if (changes.passengersOnboard !== undefined) setCapacityInput(String(updatedBus.passengersOnboard));
      return updatedBus;
    } catch (error) {
      setTrackingError(error.message);
      throw error;
    }
  };

  const updatePickup = async (item, status) => {
    try {
      const updated = await api(`/waiting/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ status }) });
      waitingData.setData(current => current.map(request => request.id === updated.id ? updated : request));
      setPickupAlerts(current => current.filter(alert => alert.id !== item.id));
      if (status === "Picked up") {
        const latestBus = await busData.refresh();
        if (latestBus?.bus) setCapacityInput(String(latestBus.bus.passengersOnboard));
      }
    } catch (error) {
      setTrackingError(error.message);
    }
  };

  const enableNotifications = async () => {
    if (typeof Notification === "undefined") {
      setNotificationPermission("unsupported");
      return;
    }
    setNotificationPermission(await Notification.requestPermission());
  };

  if (verificationData.loading) return <section className="panel"><p className="muted">Loading driver verification…</p></section>;
  if (!verificationData.data.verified) return <DriverVerificationForm resource={verificationData}/>;

  const mapBus = bus && hasFreshLocation(bus)
    ? [{ ...bus, ...(latestLocation || {}) }]
    : [];
  return <div className="driverLayout">
    <div className="mainColumn">
      <div className="statusBanner"><div><span className={bus?.accepting ? "liveDot" : "offlineDot"}/><div><p>Pickup availability</p><strong>{bus ? bus.full ? "Full — pickups off" : bus.accepting ? "Accepting passengers" : "Not accepting pickups" : "No bus assigned"}</strong></div></div><button aria-label="Toggle pickup availability" aria-pressed={bus?.accepting === true} className={`toggle ${bus?.accepting ? "on" : ""}`} onClick={() => bus && updateBus({ accepting: !bus.accepting }).catch(() => {})} disabled={!bus || bus.full}><span/></button></div>
      {trackingError && <div className="errorNote" role="alert">{trackingError}</div>}
      {busData.error && <div className="errorNote" role="alert">{busData.error}</div>}
      {!bus && !busData.loading && <div className="panel muted">No vehicle is assigned yet. Ask an administrator to assign your verified driver profile and vehicle.</div>}
      <BusMap compact buses={mapBus} locateOnLoad={false} onUserLocation={setLatestLocation}/>
      <div className="statsGrid">
        <div className="statCard"><span>Assigned vehicle</span><strong>{bus?.plate || "—"}</strong><small>{bus ? "Verified assigned vehicle" : "Waiting for assignment"}</small></div>
        <div className="statCard"><span>Current route</span><strong>{route?.name || "—"}</strong><small>{route ? `At ${bus.currentStop || route.stops[0]}` : "No route assigned"}</small></div>
        <div className="statCard"><span>Waiting on route</span><strong>{routeRequests.length}</strong><small>{nearbyRequests.length} within 2 km of your bus</small></div>
      </div>
    </div>
    <aside className="rightColumn">
      <section className="panel"><div className="panelTitle"><h3>Route & capacity</h3><span className={`statusPill ${bus?.full ? "pending" : ""}`}>{bus?.full ? "Full" : bus?.accepting ? "Available" : "Unavailable"}</span></div>
        <label className="fieldLabel">Current route</label><select value={bus?.routeId || ""} onChange={event => updateBus({ routeId: event.target.value }).catch(() => {})} disabled={!bus}>
          <option value="" disabled>{bus ? "Select a route" : "No assigned vehicle"}</option>
          {routeData.data.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <label className="fieldLabel">Current stop</label><select value={bus?.currentStop || route?.stops?.[0] || ""} onChange={event => updateBus({ currentStop: event.target.value }).catch(() => {})} disabled={!bus || !route}>
          {(route?.stops || []).map(stop => <option key={stop} value={stop}>{stop}</option>)}
        </select>
        <div className="capacityControl"><label className="fieldLabel">Passengers on board · {bus?.capacity || "0/—"}</label><div><input aria-label="Passengers on board" type="number" min="0" max={bus?.capacityTotal || 0} value={capacityInput} onChange={event => setCapacityInput(event.target.value)} disabled={!bus || !bus.capacityTotal}/><button className="textButton" onClick={() => updateBus({ passengersOnboard: capacityInput }).catch(() => {})} disabled={!bus || !bus.capacityTotal}>Update</button></div></div>
        {bus && <button className={bus.full ? "joinedButton fullBusButton" : "greenButton fullBusButton"} onClick={() => updateBus({ full: !bus.full }).catch(() => {})}>{bus.full ? "Mark seats available" : "Mark bus full"}</button>}
        {routeData.error && <div className="errorNote" role="alert">{routeData.error}</div>}
        <div className="routeProgress">{(route?.stops || []).map((stop, index) => {
          const waitingAtStop = routeRequests.filter(item => item.stop === stop);
          const next = index > currentStopIndex;
          const nearbyAtStop = waitingAtStop.filter(item => {
            const distance = distanceKm(locationForDistance, item);
            return distance !== null && distance <= 2;
          }).length;
          return <div className={`${index < currentStopIndex ? "passed" : ""} ${index === currentStopIndex ? "current" : ""}`} key={stop}><span>{index + 1}</span><div><strong>{stop}</strong><small>{waitingAtStop.length} waiting{nearbyAtStop ? ` · ${nearbyAtStop} nearby` : ""}{next ? " · upcoming" : ""}</small></div></div>;
        })}</div>
      </section>
      <section className="panel passengerQueue"><div className="panelTitle"><h3>Pickup alerts</h3><span className="countBadge">{routeRequests.length}</span></div>
        <button className="textButton notificationPermission" onClick={enableNotifications} disabled={notificationPermission === "granted" || notificationPermission === "unsupported"}>{notificationPermission === "granted" ? "Browser alerts enabled" : notificationPermission === "denied" ? "Alerts blocked in browser settings" : notificationPermission === "unsupported" ? "Browser alerts unavailable" : "Enable browser alerts"}</button>
        <p className="muted">New requests at upcoming stops appear here. Browser alerts work while this dashboard is open.</p>
        {pickupAlerts.map(item => <div className="pickupAlert" key={`alert-${item.id}`}><strong>Pickup waiting at {item.stop}</strong><span>{item.passengerName || "Passenger"}</span><button className="textButton" onClick={() => updatePickup(item, "Accepted")} disabled={!bus?.accepting || bus.full}>Accept request</button></div>)}
        {routeRequests.map(item => <div className="passengerRow" key={item.id}><div className="smallAvatar">{(item.passengerName || "P").split(" ").map(part => part[0]).join("").slice(0, 2)}</div><div><strong>{item.passengerName || "Passenger"}</strong><span>{item.stop}{nearbyRequests.some(nearby => nearby.id === item.id) ? " · nearby" : ""}</span></div><button onClick={() => updatePickup(item, "Accepted")} disabled={!bus?.accepting || bus.full}>Accept</button></div>)}
        {!routeRequests.length && <p className="muted">{waitingData.loading ? "Loading pickup requests…" : "No open pickup requests on this route."}</p>}
        {waitingData.error && <div className="errorNote" role="alert">{waitingData.error}</div>}
      </section>
      <section className="panel passengerQueue"><div className="panelTitle"><h3>Accepted pickups</h3><span className="countBadge">{activePickups.length}</span></div>
        {activePickups.map(item => <div className="passengerRow" key={`active-${item.id}`}><div className="smallAvatar">{(item.passengerName || "P").split(" ").map(part => part[0]).join("").slice(0, 2)}</div><div><strong>{item.passengerName || "Passenger"}</strong><span>{item.stop} · {item.status}</span></div><button onClick={() => updatePickup(item, item.status === "Accepted" ? "Picked up" : "Completed")}>{item.status === "Accepted" ? "Picked up" : "Complete"}</button></div>)}
        {!activePickups.length && <p className="muted">Accepted passengers and onboard trips will appear here.</p>}
      </section>
    </aside>
  </div>;
}

function AdminDashboard({ setPage }) {
  const analyticsData = useApiData("/analytics", null);
  const usersData = useApiData("/users", []);
  const subscriptionsData = useApiData("/subscriptions", []);
  const analytics = analyticsData.data || {};
  const users = usersData.data;
  const subscriptions = subscriptionsData.data;
  const recentUsers = [...users].sort((a, b) => (Date.parse(b.createdAt || "") || 0) - (Date.parse(a.createdAt || "") || 0)).slice(0, 5);
  const activeSubscriptions = subscriptions.filter(item => item.status === "Active").length;
  const expiredSubscriptions = subscriptions.filter(item => item.status === "Expired").length;
  const otherSubscriptions = subscriptions.length - activeSubscriptions - expiredSubscriptions;
  const unverifiedDrivers = users.filter(item => item.role === "driver" && !item.verified).length;
  const stats = [
    ["Total passengers", analytics.totalPassengers ?? 0, "Passenger accounts"],
    ["Driver accounts", analytics.totalDrivers ?? 0, "Registered drivers"],
    ["Monthly revenue", `K${Number(analytics.monthlyRevenue || 0).toLocaleString()}`, "Recorded paid transactions"],
    ["Active subscriptions", analytics.activeSubscriptions ?? activeSubscriptions, "Subscription records"]
  ];
  const routesByActivity = analytics.popularRoutes || [];
  const maxRouteActivity = Math.max(0, ...routesByActivity.map(route => Number(route.activity) || 0));
  return <div className="adminLayout">
    <div className="mainColumn">
      <div className="statsGrid adminStats">{stats.map((stat,i)=><div className="statCard" key={stat[0]}><div className="statTop"><span>{stat[0]}</span><Icon name={i===0?"users":i===1?"bus":i===2?"wallet":"chart"}/></div><strong>{stat[1]}</strong><small>{stat[2]}</small></div>)}</div>
      {(analyticsData.error || usersData.error || subscriptionsData.error) && <div className="errorNote" role="alert">{analyticsData.error || usersData.error || subscriptionsData.error}</div>}
      <section className="panel activityChart"><div className="panelTitle"><div><p className="eyebrow">CURRENT OPERATIONS</p><h3>Live service totals</h3></div></div>
        <div className="statsGrid"><div className="statCard"><span>Live buses</span><strong>{analytics.liveBuses ?? 0}</strong><small>Recent GPS updates only</small></div><div className="statCard"><span>Open reports</span><strong>{analytics.openReports ?? 0}</strong><small>Awaiting admin review</small></div><div className="statCard"><span>Active routes</span><strong>{analytics.activeRoutes ?? 0}</strong><small>Configured routes</small></div></div>
      </section>
      <section className="panel tablePanel"><div className="panelTitle"><h3>Recent registrations</h3><button className="textButton" onClick={() => setPage("Users")}>View all</button></div>
        <table><thead><tr><th>User</th><th>Profile</th><th>Contact</th><th>Created</th><th>Status</th></tr></thead><tbody>{recentUsers.map(person => <tr key={person.id}><td><div className="tableUser"><span>{(person.name || "?").split(" ").map(part => part[0]).join("").slice(0, 2)}</span><strong>{person.name}</strong></div></td><td>{person.role}</td><td>{person.phone || "—"}</td><td>{person.createdAt ? new Date(person.createdAt).toLocaleDateString() : "Date unavailable"}</td><td><span className={`statusPill ${person.status === "Active" ? "" : "pending"}`}>{person.status || "Unknown"}</span></td></tr>)}</tbody></table>
        {!recentUsers.length && <p className="muted">{usersData.loading ? "Loading accounts…" : "No user accounts found."}</p>}
      </section>
    </div>
    <aside className="rightColumn">
      <section className="panel"><div className="panelTitle"><h3>Pickup requests by route</h3><button className="textButton" onClick={() => setPage("Routes")}>Manage</button></div>{routesByActivity.map(route => <div className="popularRoute" key={route.id || route.name}><div><strong>{route.name}</strong><span>{route.activity} open requests</span></div><div className="progressBar"><span style={{width:`${maxRouteActivity ? Number(route.activity) / maxRouteActivity * 100 : 0}%`}}/></div></div>)}{!routesByActivity.length && <p className="muted">No pickup requests have been recorded.</p>}</section>
      <section className="panel"><div className="panelTitle"><h3>Subscription health</h3></div><div className="legend"><span>Active <b>{activeSubscriptions}</b></span><span>Expired <b>{expiredSubscriptions}</b></span><span>Other statuses <b>{otherSubscriptions}</b></span></div>{subscriptionsData.error && <div className="errorNote" role="alert">{subscriptionsData.error}</div>}</section>
      <section className="panel alertPanel"><div className="alertTitle"><Icon name="report"/><strong>Needs attention</strong></div><p>{unverifiedDrivers} unverified drivers · {analytics.openReports ?? 0} open reports</p><button onClick={() => setPage(unverifiedDrivers ? "Drivers" : "Reports")}>Review records</button></section>
    </aside>
  </div>;
}

function FeaturePage({ page, role }) {
  const endpointByPage = {
    "My journeys": "/waiting",
    Passengers: "/waiting",
    Notifications: "/announcements",
    Ratings: "/ratings",
    Users: "/users",
    Drivers: "/users",
    Verification: "/me/verification",
    Subscriptions: "/subscriptions",
    Payments: "/payments",
    Reports: "/reports",
    Announcements: "/announcements",
    "Bus status": "/me/bus",
    Settings: "/me"
  };
  const resourcePath = page === "Announcements" && role === "admin" ? "/admin/announcements" : endpointByPage[page] || null;
  const resource = useApiData(resourcePath, page === "Bus status" ? { bus: null } : page === "Settings" ? { user: null } : page === "Verification" ? { verified: false, status: "not_submitted", details: null, reviewNote: "" } : []);
  const routesData = useApiData(["Nearby stops", "Track a bus", "My route", "Routes"].includes(page) ? "/routes" : null, []);
  const busesData = useApiData(["Track a bus", "Routes", "My route"].includes(page) ? "/buses" : null, []);
  const usersData = useApiData(["Routes", "Subscriptions"].includes(page) && role === "admin" ? "/users" : null, []);
  const packagesData = useApiData(["Subscription", "Subscriptions"].includes(page) ? "/packages" : null, []);
  const subscriptionsData = useApiData(["Subscription", "Subscriptions"].includes(page) ? "/subscriptions" : null, []);
  const sosData = useApiData(page === "Support" && role === "admin" ? "/sos" : null, []);
  const [value, setValue] = useState("");
  const [title, setTitle] = useState("");
  const [score, setScore] = useState(5);
  const [plate, setPlate] = useState("");
  const [driverId, setDriverId] = useState("");
  const [routeId, setRouteId] = useState("");
  const [seats, setSeats] = useState("14");
  const [subscriptionDriverId, setSubscriptionDriverId] = useState("");
  const [packageId, setPackageId] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [planName, setPlanName] = useState("");
  const [planDays, setPlanDays] = useState("30");
  const [planPrice, setPlanPrice] = useState("");
  const [packageDrafts, setPackageDrafts] = useState({});
  const [subscriptionStatusDrafts, setSubscriptionStatusDrafts] = useState({});
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [sosError, setSosError] = useState("");
  const [sosSuccess, setSosSuccess] = useState("");
  const [reportError, setReportError] = useState("");
  const [reportSuccess, setReportSuccess] = useState("");

  useEffect(() => {
    if (!routeId && routesData.data.length) setRouteId(routesData.data[0].id);
  }, [routeId, routesData.data]);
  useEffect(() => {
    if (!driverId && usersData.data.length) setDriverId(usersData.data.find(user => user.role === "driver")?.id || "");
  }, [driverId, usersData.data]);
  useEffect(() => {
    if (!subscriptionDriverId && usersData.data.length) {
      setSubscriptionDriverId(usersData.data.find(user => user.role === "driver" && user.status === "Active" && user.verified === true)?.id || "");
    }
  }, [subscriptionDriverId, usersData.data]);
  useEffect(() => {
    if (packagesData.data.length && !packagesData.data.some(item => item.id === packageId && item.active)) {
      setPackageId(packagesData.data.find(item => item.active)?.id || "");
    }
  }, [packageId, packagesData.data]);
  useEffect(() => {
    setActionError("");
    setActionSuccess("");
  }, [page]);

  const runAction = async action => {
    setActionError("");
    setActionSuccess("");
    try {
      await action();
    } catch (error) {
      setActionError(error.message);
    }
  };
  const liveBuses = busesData.data.filter(bus => hasFreshLocation(bus));
  const signedInUser = resource.data?.user;

  if (page === "Support") return <div className="featureGrid">
    <section className="panel"><h2>Emergency support</h2><p className="muted">SOS alerts are stored for Pick Up X administrators. This does not contact emergency services.</p><button className="sosButton" onClick={async () => {
      setSosError("");
      setSosSuccess("");
      try {
      let location = null;
      if (navigator.geolocation) {
        location = await new Promise(resolve => navigator.geolocation.getCurrentPosition(
          ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
        ));
      }
      await api("/sos", { method: "POST", body: JSON.stringify(location || {}) });
      setSosSuccess(location ? "SOS alert recorded for admin review with your location." : "SOS alert recorded without location for admin review.");
      } catch (error) {
        setSosError(error.message);
      }
    }}><Icon name="sos" size={28}/>SEND SOS ALERT</button>
      {sosSuccess && <div className="successNote">{sosSuccess}</div>}{sosError && <div className="errorNote" role="alert">{sosError}</div>}
      {role === "admin" && <div className="recordsList"><h3>SOS alerts</h3>{sosData.error && <div className="errorNote" role="alert">{sosData.error}</div>}
        {sosData.data.map(alert => <div className="settingRow driverAdminRow" key={alert.id}><div className="driverAdminDetails"><strong>{alert.name} · {alert.status || "Open"}</strong><span>{new Date(alert.createdAt).toLocaleString()}{Number.isFinite(Number(alert.lat)) && Number.isFinite(Number(alert.lng)) ? ` · ${Number(alert.lat).toFixed(5)}, ${Number(alert.lng).toFixed(5)}` : " · No location provided"}</span>{alert.description && <span>{alert.description}</span>}</div>
          <button className="textButton" onClick={() => runAction(async () => {
            const status = (alert.status || "Open") === "Open" ? "Acknowledged" : alert.status === "Acknowledged" ? "Resolved" : "Open";
            const updated = await api(`/sos/${encodeURIComponent(alert.id)}`, { method: "PATCH", body: JSON.stringify({ status }) });
            sosData.setData(current => current.map(item => item.id === updated.id ? updated : item));
            setActionSuccess(`SOS alert ${status.toLowerCase()}.`);
          })}>{(alert.status || "Open") === "Open" ? "Acknowledge" : alert.status === "Acknowledged" ? "Resolve" : "Reopen"}</button></div>)}
        {!sosData.data.length && <p className="muted">{sosData.loading ? "Loading SOS alerts…" : "No SOS alerts recorded."}</p>}
      </div>}
      {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    </section>
    <section className="panel"><h3>Safety reports</h3><textarea value={value} onChange={event => setValue(event.target.value)} placeholder="Describe misconduct or suspicious activity" maxLength={2000}/><button className="greenButton" disabled={value.trim().length < 5} onClick={async () => {
      setReportError("");
      setReportSuccess("");
      try {
        await api("/reports", { method: "POST", body: JSON.stringify({ description: value.trim() }) });
        setValue("");
        setReportSuccess("Your report has been saved for review.");
      } catch (error) {
        setReportError(error.message);
      }
    }}>Submit report</button>
      {reportSuccess && <div className="successNote">{reportSuccess}</div>}{reportError && <div className="errorNote" role="alert">{reportError}</div>}
    </section>
  </div>;

  if (page === "Settings") {
    const preferences = signedInUser?.preferences || {};
    const preferenceOptions = [
      ["shareLiveLocation", "Share live location while using pickup", "Location is shared only when you request or accept a pickup."],
      ["tripNotifications", "Receive trip notifications", "Receive updates about pickup requests."],
      ["emergencyNotifications", "Send emergency alerts to contacts", "Save your emergency notification preference."],
      ["routeRecommendations", "Improve route recommendations", "Allow route suggestions based on your activity."]
    ];
    return <section className="panel settingsPanel"><h2>Privacy & account settings</h2>
      {resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
      {preferenceOptions.map(([key, label, description]) => <div className="settingRow" key={key}><div><strong>{label}</strong><span>{description}</span></div><button aria-label={label} aria-pressed={preferences[key] === true} className={`toggle smallToggle ${preferences[key] === true ? "on" : ""}`} onClick={() => runAction(async () => {
        const result = await api("/me", { method: "PATCH", body: JSON.stringify({ preferences: { [key]: preferences[key] !== true } }) });
        resource.setData(result);
        setActionSuccess("Your preferences have been saved.");
      })}><span/></button></div>)}
      {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    </section>;
  }

  if (page === "Verification" && role === "driver") return <DriverVerificationForm resource={resource}/>;

  if (page === "My journeys") return <section className="panel"><h2>My pickup requests</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
    {resource.data.map(item => <div className="settingRow" key={item.id}><div><strong>{item.stop} · {item.status}</strong><span>{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Date unavailable"}</span></div>{item.status === "Waiting" && <button className="textButton" onClick={() => runAction(async () => {
      await api(`/waiting/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ status: "Cancelled" }) });
      await resource.refresh();
      setActionSuccess("Pickup request cancelled.");
    })}>Cancel</button>}</div>)}
    {!resource.data.length && <p className="muted">{resource.loading ? "Loading pickup requests…" : "You have no pickup requests."}</p>}
    {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
  </section>;

  if (page === "Track a bus") return <div className="mainColumn">
    <BusMap buses={liveBuses}/>
    <section className="panel"><h2>Live bus locations</h2>{busesData.error && <div className="errorNote" role="alert">{busesData.error}</div>}
      {liveBuses.map(bus => <div className="settingRow" key={bus.id}><div><strong>{bus.plate} · {bus.driverName || "Driver"}</strong><span>{routesData.data.find(route => route.id === bus.routeId)?.name || bus.routeId} · Updated {new Date(bus.locationUpdatedAt).toLocaleTimeString()}</span></div><span className={`statusPill ${bus.full || !bus.accepting ? "pending" : ""}`}>{bus.full ? "Full" : bus.accepting ? "Live" : "Not accepting"}</span></div>)}
      {!liveBuses.length && <p className="muted">No drivers are sharing a recent location.</p>}
    </section>
  </div>;

  if (page === "Nearby stops" || page === "My route") return <div className="featureGrid">
    {routesData.data.map(route => <section className="panel" key={route.id}><h2>{route.name}</h2><p className="muted">{route.from} to {route.to} · {route.fare}</p><div className="routeProgress">{(route.stops || []).map((stop, index) => <div key={stop}><span>{index + 1}</span><div><strong>{stop}</strong></div></div>)}</div></section>)}
    {!routesData.data.length && <section className="panel"><p className="muted">{routesData.loading ? "Loading route stops…" : routesData.error || "No route stops are configured."}</p></section>}
  </div>;

  if (page === "Passengers") return <section className="panel"><h2>Pickup requests on your route</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
    {resource.data.filter(item => ["Waiting", "Accepted", "Picked up"].includes(item.status)).map(item => <div className="settingRow" key={item.id}><div><strong>{item.passengerName || "Passenger"} · {item.status}</strong><span>{item.stop}</span></div>{item.status !== "Completed" && <button className="textButton" onClick={() => runAction(async () => {
      const nextStatus = item.status === "Waiting" ? "Accepted" : item.status === "Accepted" ? "Picked up" : "Completed";
      await api(`/waiting/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
      await resource.refresh();
    })}>{item.status === "Waiting" ? "Accept" : item.status === "Accepted" ? "Picked up" : "Complete"}</button>}</div>)}
    {!resource.data.length && <p className="muted">No pickup requests have been recorded.</p>}
    {actionError && <div className="errorNote" role="alert">{actionError}</div>}
  </section>;

  if (page === "Notifications") return <section className="panel"><h2>Announcements</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
    {resource.data.map(item => <div className="settingRow" key={item.id}><div><strong>{item.title || "Announcement"}</strong><span>{item.message || item.body}</span></div><span className="muted">{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}</span></div>)}
    {!resource.data.length && <p className="muted">{resource.loading ? "Loading announcements…" : "No active announcements."}</p>}
  </section>;

  if (page === "Ratings") return <section className="panel settingsPanel"><h2>Rate your trip</h2><label className="fieldLabel">Rating</label><select value={score} onChange={event => setScore(Number(event.target.value))}>{[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} star{value === 1 ? "" : "s"}</option>)}</select><textarea value={value} onChange={event => setValue(event.target.value)} placeholder="Optional feedback" maxLength={1000}/><button className="greenButton" onClick={() => runAction(async () => {
    await api("/ratings", { method: "POST", body: JSON.stringify({ score, comment: value.trim() }) });
    setValue("");
    setActionSuccess("Your rating has been saved.");
  })}>Submit rating</button>
    {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    <h3>Recent ratings</h3>{resource.data.map(rating => <p key={rating.id}>{rating.score}/5 · {rating.comment || "No comment"}</p>)}
  </section>;

  if (page === "Users" || page === "Drivers") {
    const people = resource.data.filter(person => page === "Drivers" ? person.role === "driver" : true);
    return <section className="panel"><h2>{page}</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
      <div className="recordsList">{people.map(person => <div className="settingRow driverAdminRow" key={person.id}><div className="driverAdminDetails"><strong>{person.name} · {person.role}</strong><span>{person.email} · {person.status}{person.role === "driver" ? ` · ${person.verified ? "Verified" : person.verificationStatus === "changes_requested" ? "Changes requested" : person.verification ? "Verification pending" : "Details not submitted"}` : ""}</span>
        {person.role === "driver" && person.verification && <span className="verificationDetails">Identity: {person.verification.legalName} · ID: {person.verification.nationalId} · License: {person.verification.licenseNumber} (expires {person.verification.licenseExpiry}) · Vehicle: {person.verification.vehicleMakeModel}, {person.verification.vehiclePlate}</span>}
        {person.role === "driver" && person.verificationReviewNote && <span className="verificationDetails">Review note: {person.verificationReviewNote}</span>}
      </div><div className="driverAdminActions">
        {person.role === "driver" && person.verification && (person.verified
          ? <button className="textButton" onClick={() => runAction(async () => {
            const updated = await api(`/users/${encodeURIComponent(person.id)}/verification`, { method: "PATCH", body: JSON.stringify({ verified: false, reviewNote: "Verification was revoked by an administrator." }) });
            resource.setData(current => current.map(user => user.id === updated.id ? updated : user));
            setActionSuccess("Driver verification revoked.");
          })}>Revoke</button>
          : <><button className="textButton" onClick={() => runAction(async () => {
            const updated = await api(`/users/${encodeURIComponent(person.id)}/verification`, { method: "PATCH", body: JSON.stringify({ verified: true }) });
            resource.setData(current => current.map(user => user.id === updated.id ? updated : user));
            setActionSuccess("Driver verification approved.");
          })}>Approve</button><button className="textButton" onClick={() => runAction(async () => {
            const updated = await api(`/users/${encodeURIComponent(person.id)}/verification`, { method: "PATCH", body: JSON.stringify({ verified: false, reviewNote: "Please correct your identity or vehicle details and resubmit." }) });
            resource.setData(current => current.map(user => user.id === updated.id ? updated : user));
            setActionSuccess("Driver asked to resubmit verification details.");
          })}>Request changes</button></>)}
        <button className="textButton" onClick={() => runAction(async () => {
          const status = person.status === "Active" ? "Suspended" : "Active";
          const updated = await api(`/users/${encodeURIComponent(person.id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
          resource.setData(current => current.map(user => user.id === updated.id ? updated : user));
          setActionSuccess(`Account ${status.toLowerCase()}.`);
        })}>{person.status === "Active" ? "Suspend" : "Activate"}</button>
      </div></div>)}</div>
      {!people.length && <p className="muted">{resource.loading ? "Loading accounts…" : "No accounts found."}</p>}
      {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    </section>;
  }

  if (page === "Routes") return <div className="featureGrid">
    <section className="panel"><h2>Configured routes</h2>{routesData.data.map(route => <div className="settingRow" key={route.id}><div><strong>{route.name}</strong><span>{route.from} to {route.to} · {route.fare}</span></div><span className="statusPill">{route.status}</span></div>)}
      {routesData.error && <div className="errorNote" role="alert">{routesData.error}</div>}
    </section>
    <section className="panel"><h2>Assign a bus</h2><form onSubmit={event => {event.preventDefault();runAction(async () => {
      await api("/buses", { method: "POST", body: JSON.stringify({ plate, driverId, routeId, seats }) });
      setPlate("");
      await busesData.refresh();
      setActionSuccess("Bus assigned. The driver can now share live location from their account.");
    });}}>
      <label className="fieldLabel">Vehicle registration</label><input value={plate} onChange={event => setPlate(event.target.value)} required maxLength={32}/>
      <label className="fieldLabel">Driver</label><select value={driverId} onChange={event => setDriverId(event.target.value)} required><option value="" disabled>Select a verified driver</option>{usersData.data.filter(user => user.role === "driver" && user.status === "Active" && user.verified === true).map(user => <option key={user.id} value={user.id}>{user.name}</option>)}</select>
      <label className="fieldLabel">Route</label><select value={routeId} onChange={event => setRouteId(event.target.value)} required>{routesData.data.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}</select>
      <label className="fieldLabel">Seats</label><input type="number" min="1" max="100" value={seats} onChange={event => setSeats(event.target.value)} required/>
      <button className="greenButton" type="submit">Assign vehicle</button>
    </form>
    {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    {busesData.data.map(bus => <p key={bus.id}>{bus.plate} · {bus.driverName || bus.driverId} · {routesData.data.find(route => route.id === bus.routeId)?.name || bus.routeId}</p>)}
    </section>
  </div>;

  if (page === "Subscription") return <div><p className="panel muted">Airtel Money checkout is not active until merchant API credentials are configured. No payment will be simulated.</p>
    <div className="packages">{packagesData.data.map(pkg => <section className="packageCard" key={pkg.id}><h3>{pkg.name}</h3><strong>K{Number(pkg.price).toLocaleString()}</strong><span>{pkg.periodDays} days</span><button disabled={!pkg.active}>Choose package</button></section>)}</div>
    <section className="panel"><h2>Your subscriptions</h2>{subscriptionsData.data.map(item => <div className="settingRow" key={item.id}><div><strong>{item.packageName || item.name || "Subscription"}</strong><span>{item.status} · {item.endDate || "End date unavailable"}</span></div></div>)}
      {!subscriptionsData.data.length && <p className="muted">No subscriptions recorded.</p>}</section>
  </div>;

  if (page === "Subscriptions" && role === "admin") return <div className="adminSubscriptions">
    <div className="featureGrid">
      <section className="panel"><h2>Assign a subscription</h2><p className="muted">This records an administrator-granted subscription; it does not create or confirm a payment.</p>
        {usersData.error && <div className="errorNote" role="alert">{usersData.error}</div>}{packagesData.error && <div className="errorNote" role="alert">{packagesData.error}</div>}
        <form onSubmit={event => {event.preventDefault();runAction(async () => {
          await api("/subscriptions", { method: "POST", body: JSON.stringify({ driverId: subscriptionDriverId, packageId, startDate }) });
          await resource.refresh();
          setActionSuccess("Subscription assigned. No payment was recorded.");
        });}}>
          <label className="fieldLabel">Verified driver</label><select value={subscriptionDriverId} onChange={event => setSubscriptionDriverId(event.target.value)} required>
            <option value="" disabled>Select a verified driver</option>{usersData.data.filter(user => user.role === "driver" && user.status === "Active" && user.verified === true).map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select>
          <label className="fieldLabel">Plan</label><select value={packageId} onChange={event => setPackageId(event.target.value)} required>
            <option value="" disabled>Select an active package</option>{packagesData.data.filter(pkg => pkg.active).map(pkg => <option key={pkg.id} value={pkg.id}>{pkg.name} · K{Number(pkg.price).toLocaleString()} · {pkg.periodDays} days</option>)}
          </select>
          <label className="fieldLabel">Start date</label><input className="adminDateInput" type="date" min={new Date().toISOString().slice(0, 10)} max={new Date().toISOString().slice(0, 10)} value={startDate} onChange={event => setStartDate(event.target.value)} required/>
          <button className="greenButton" type="submit" disabled={!subscriptionDriverId || !packageId}>Assign subscription</button>
        </form>
        {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
      </section>
      <section className="panel"><h2>Create a package</h2>
        <form onSubmit={event => {event.preventDefault();runAction(async () => {
          const created = await api("/packages", { method: "POST", body: JSON.stringify({ name: planName, periodDays: planDays, price: planPrice }) });
          packagesData.setData(current => [...current, created]);
          setPlanName("");
          setPlanPrice("");
          setActionSuccess("Subscription package created.");
        });}}>
          <label className="fieldLabel">Package name</label><input value={planName} onChange={event => setPlanName(event.target.value)} required minLength={2} maxLength={80}/>
          <label className="fieldLabel">Duration (days)</label><input type="number" min="1" max="366" value={planDays} onChange={event => setPlanDays(event.target.value)} required/>
          <label className="fieldLabel">Price (K)</label><input type="number" min="0" max="1000000" step="0.01" value={planPrice} onChange={event => setPlanPrice(event.target.value)} required/>
          <button className="greenButton" type="submit">Create package</button>
        </form>
        {actionError && <div className="errorNote" role="alert">{actionError}</div>}
      </section>
    </div>
    <section className="panel"><h2>Subscription records</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
      {resource.data.map(item => <div className="settingRow driverAdminRow" key={item.id}><div className="driverAdminDetails"><strong>{item.packageName || item.name || "Subscription"} · {item.driverName || usersData.data.find(user => user.id === item.driverId)?.name || item.driverId}</strong><span>{item.status} · K{Number(item.amount || 0).toLocaleString()} · {item.startDate || "Start unavailable"} to {item.endDate || "End date unavailable"} · Payment: {item.paymentStatus || "Not linked"}</span></div>
        <div className="driverAdminActions"><select aria-label={`Set subscription status for ${item.packageName || item.id}`} value={subscriptionStatusDrafts[item.id] ?? item.status} onChange={event => setSubscriptionStatusDrafts(current => ({ ...current, [item.id]: event.target.value }))}><option>Active</option><option>Expired</option><option>Cancelled</option></select>
          <button className="textButton" disabled={(subscriptionStatusDrafts[item.id] ?? item.status) === item.status} onClick={() => runAction(async () => {
            const updated = await api(`/subscriptions/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ status: subscriptionStatusDrafts[item.id] }) });
            resource.setData(current => current.map(subscription => subscription.id === updated.id ? updated : subscription));
            setSubscriptionStatusDrafts(current => ({ ...current, [item.id]: updated.status }));
            setActionSuccess("Subscription status updated.");
          })}>Save status</button>
        </div></div>)}
      {!resource.data.length && <p className="muted">{resource.loading ? "Loading subscriptions…" : "No subscriptions found."}</p>}
      {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    </section>
    <section className="panel"><h2>Subscription packages</h2>{packagesData.error && <div className="errorNote" role="alert">{packagesData.error}</div>}
      {packagesData.data.map(pkg => {
        const draft = packageDrafts[pkg.id] || pkg;
        return <div className="packageAdminRow" key={pkg.id}><label><span>Package</span><input aria-label={`${pkg.name} package name`} value={draft.name} onChange={event => setPackageDrafts(current => ({ ...current, [pkg.id]: { ...draft, name: event.target.value } }))}/></label>
          <label><span>Days</span><input aria-label={`${pkg.name} package duration`} type="number" min="1" max="366" value={draft.periodDays} onChange={event => setPackageDrafts(current => ({ ...current, [pkg.id]: { ...draft, periodDays: event.target.value } }))}/></label>
          <label><span>Price (K)</span><input aria-label={`${pkg.name} package price`} type="number" min="0" max="1000000" step="0.01" value={draft.price} onChange={event => setPackageDrafts(current => ({ ...current, [pkg.id]: { ...draft, price: event.target.value } }))}/></label>
          <button className="textButton" disabled={draft.name === pkg.name && Number(draft.periodDays) === Number(pkg.periodDays) && Number(draft.price) === Number(pkg.price)} onClick={() => runAction(async () => {
            const updated = await api(`/packages/${encodeURIComponent(pkg.id)}`, { method: "PATCH", body: JSON.stringify({ name: draft.name, periodDays: draft.periodDays, price: draft.price }) });
            packagesData.setData(current => current.map(item => item.id === updated.id ? updated : item));
            setPackageDrafts(current => ({ ...current, [pkg.id]: updated }));
            setActionSuccess("Package updated.");
          })}>Save</button>
          <button className="textButton" onClick={() => runAction(async () => {
            const updated = await api(`/packages/${encodeURIComponent(pkg.id)}`, { method: "PATCH", body: JSON.stringify({ active: !pkg.active }) });
            packagesData.setData(current => current.map(item => item.id === updated.id ? updated : item));
            setActionSuccess(updated.active ? "Package activated." : "Package deactivated.");
          })}>{pkg.active ? "Deactivate" : "Activate"}</button>
        </div>;
      })}
    </section>
  </div>;

  if (page === "Payments") return <section className="panel"><h2>Payment records</h2><p className="muted">Records are read from PostgreSQL. Payment status is provider-confirmed and read-only here; checkout is unavailable until Airtel Money credentials and verified provider configuration are added.</p>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
    {resource.data.map(payment => <div className="settingRow" key={payment.id}><div><strong>{payment.reference || payment.id} · K{Number(payment.amount || 0).toLocaleString()}</strong><span>{payment.method || "Method unavailable"} · {payment.date || payment.createdAt || "Date unavailable"}</span></div><span className={`statusPill ${payment.status === "Paid" ? "" : "pending"}`}>{payment.status || "Unknown"}</span></div>)}
    {!resource.data.length && <p className="muted">{resource.loading ? "Loading payment records…" : "No payment records found."}</p>}
  </section>;

  if (page === "Reports") return <section className="panel"><h2>Safety reports</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
    {resource.data.map(report => <div className="settingRow" key={report.id}><div><strong>{report.reporterName || "User"} · {report.status}</strong><span>{report.description || report.details || "No details"} · {report.createdAt ? new Date(report.createdAt).toLocaleString() : "Date unavailable"}</span></div><button className="textButton" onClick={() => runAction(async () => {
      const status = report.status === "Open" ? "Reviewed" : report.status === "Reviewed" ? "Closed" : "Open";
      const updated = await api(`/reports/${encodeURIComponent(report.id)}`, { method: "PATCH", body: JSON.stringify({ status }) });
      resource.setData(current => current.map(item => item.id === updated.id ? updated : item));
      setActionSuccess(`Report marked ${status.toLowerCase()}.`);
    })}>{report.status === "Open" ? "Mark reviewed" : report.status === "Reviewed" ? "Close report" : "Reopen report"}</button></div>)}
    {!resource.data.length && <p className="muted">{resource.loading ? "Loading reports…" : "No safety reports found."}</p>}
    {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
  </section>;

  if (page === "Announcements" && role === "admin") return <div className="featureGrid"><section className="panel"><h2>Publish an announcement</h2><form onSubmit={event => {event.preventDefault();runAction(async () => {
    await api("/announcements", { method: "POST", body: JSON.stringify({ title, message: value }) });
    setTitle("");
    setValue("");
    await resource.refresh();
    setActionSuccess("Announcement published.");
  });}}>
      <label className="fieldLabel">Title</label><input value={title} onChange={event => setTitle(event.target.value)} required maxLength={120}/>
      <label className="fieldLabel">Message</label><textarea value={value} onChange={event => setValue(event.target.value)} required maxLength={2000}/>
      <button className="greenButton" type="submit">Publish</button>
    </form>{actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    </section><section className="panel"><h2>Announcements</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
      {resource.data.map(item => <div className="settingRow driverAdminRow" key={item.id}><div className="driverAdminDetails"><strong>{item.title} · {item.active ? "Published" : "Archived"}</strong><span>{item.message}</span><small>{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Date unavailable"}</small></div>
        <button className="textButton" onClick={() => runAction(async () => {
          const updated = await api(`/announcements/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ active: !item.active }) });
          resource.setData(current => current.map(announcement => announcement.id === updated.id ? updated : announcement));
          setActionSuccess(updated.active ? "Announcement republished." : "Announcement archived.");
        })}>{item.active ? "Archive" : "Republish"}</button></div>)}
      {!resource.data.length && <p className="muted">{resource.loading ? "Loading announcements…" : "No announcements have been published."}</p>}
      {actionSuccess && <div className="successNote">{actionSuccess}</div>}{actionError && <div className="errorNote" role="alert">{actionError}</div>}
    </section></div>;

  if (page === "Bus status") return <section className="panel"><h2>Assigned bus status</h2>{resource.error && <div className="errorNote" role="alert">{resource.error}</div>}
    {resource.data.bus ? <><div className="settingRow"><div><strong>{resource.data.bus.plate}</strong><span>{resource.data.bus.accepting ? "Accepting pickups" : "Not accepting pickups"} · {resource.data.bus.locationUpdatedAt ? `Location updated ${new Date(resource.data.bus.locationUpdatedAt).toLocaleTimeString()}` : "No live location yet"}</span></div><button className={`toggle ${resource.data.bus.accepting ? "on" : ""}`} onClick={() => runAction(async () => {
      const updated = await api("/me/bus", { method: "PATCH", body: JSON.stringify({ accepting: !resource.data.bus.accepting }) });
      resource.setData({ bus: updated });
    })}><span/></button></div></> : <p className="muted">{resource.loading ? "Loading assigned bus…" : "No bus is assigned to your driver account."}</p>}
    {actionError && <div className="errorNote" role="alert">{actionError}</div>}
  </section>;

  return <section className="panel emptyPage"><Icon name="grid" size={30}/><h2>{page}</h2><p className="muted">No data source is configured for this screen.</p></section>;
}

function AuthScreen({ onEnter, sessionError }) {
  const [mode, setMode] = useState("login");
  const [role, setRole] = useState("passenger");
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [error, setError] = useState("");
  const [showWelcome, setShowWelcome] = useState(true);

  useEffect(() => {
    if (!sessionError) return;
    setShowWelcome(false);
    setError(sessionError);
  }, [sessionError]);

  const submit = async event => {
    event.preventDefault();
    setError("");
    try {
      const path = mode === "login" ? "/auth/login" : "/auth/register";
      const payload = mode === "login"
        ? { email: form.email, password: form.password }
        : { ...form, role };
      const result = await api(path, { method: "POST", body: JSON.stringify(payload) });
      localStorage.setItem("pux_token", result.token);
      onEnter(result.user.role, result.user);
    } catch (submitError) {
      setError(submitError.message);
    }
  };

  if (showWelcome) return <main className="welcomeScreen">
    <header className="welcomeHeader"><Logo/><button className="welcomeSupport" onClick={() => setShowWelcome(false)}>Sign in</button></header>
    <section className="welcomeHero" style={{ backgroundImage: `linear-gradient(180deg,rgba(8,15,10,.62),rgba(8,15,10,.68)),url(${welcomeBackground})` }}>
      <p className="eyebrow">YOUR RIDE. YOUR ROUTE. YOUR TIME.</p>
      <h1>Welcome to<br/><span>Pick Up X.</span></h1>
      <p>Live routes, safer journeys and a smarter way to move around Lusaka.</p>
    </section>
    <section className="welcomeProfiles">
      <h2>Choose where you want to go</h2>
      <p>Sign in to your Pick Up X profile</p>
      <div className="welcomeProfileGrid">
        <button className={role === "passenger" ? "selected" : ""} onClick={() => setRole("passenger")}><span className="profileIcon passengerIcon"><Icon name="user" size={24}/></span><div><strong>Passenger</strong><small>Track buses and plan your journey</small></div><b>›</b></button>
        <button className={role === "driver" ? "selected" : ""} onClick={() => setRole("driver")}><span className="profileIcon driverIcon"><Icon name="bus" size={24}/></span><div><strong>Driver</strong><small>Manage routes and pickups</small></div><b>›</b></button>
      </div>
      <button className="welcomeContinue" onClick={() => setShowWelcome(false)}>Continue as {role === "driver" ? "Driver" : "Passenger"} <span>→</span></button>
    </section>
  </main>;

  return <main className="authScreen">
    <section className="authVisual">
      <Logo/>
      <div className="authCopy">
        <p className="eyebrow">PUBLIC TRANSPORT, REIMAGINED</p>
        <h1>Don’t wait.<br/>Know where it is.</h1>
        <p>Live routes, safer journeys and a smarter way to move around Lusaka.</p>
      </div>
    </section>
    <section className="authForm">
      <form className="authCard" onSubmit={submit}>
        <div className="mobileLogo"><Logo/></div>
        <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
        <p>{mode === "login" ? "Sign in to continue your journey" : "Choose a profile and get moving"}</p>
        {mode === "register" && <input value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Full name" required/>}
        <input type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} placeholder="Email address" required/>
        {mode === "register" && <input value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })} placeholder="Phone number" required/>}
        <input type="password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} placeholder="Password" required/>
        {mode === "register" && <div className="profilePicker">{["passenger", "driver"].map(item => <button type="button" key={item} className={role === item ? "active" : ""} onClick={() => setRole(item)}>{item === "passenger" ? <Icon name="user"/> : <Icon name="bus"/>}<span>{item[0].toUpperCase() + item.slice(1)}</span></button>)}</div>}
        {error && <div className="errorNote" role="alert">{error}</div>}
        <button className="authSubmit" type="submit">{mode === "login" ? "Sign in" : "Create account"}</button>
        <button className="authSwitch" type="button" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "New to Pick Up X? Create an account" : "Already registered? Sign in"}</button>
      </form>
    </section>
  </main>;
}

function DriverPickupNotifier() {
  useEffect(() => {
    let active = true;
    let interval;
    let lastRouteId = null;
    let knownRequestIds = new Set();
    const poll = async () => {
      try {
        const verification = await api("/me/verification");
        if (!active || !verification.verified) return;
        const [busResult, routeList, requests] = await Promise.all([
          api("/me/bus"),
          api("/routes"),
          api("/waiting")
        ]);
        if (!active || !busResult.bus) return;
        const bus = busResult.bus;
        const route = routeList.find(item => item.id === bus.routeId);
        if (!route) return;
        if (lastRouteId !== bus.routeId) {
          lastRouteId = bus.routeId;
          knownRequestIds = new Set(requests.filter(item => item.status === "Waiting").map(item => item.id));
          return;
        }
        const currentStopIndex = Math.max(0, route.stops.indexOf(bus.currentStop));
        const upcomingStops = new Set(route.stops.slice(currentStopIndex + 1));
        const newRequests = requests.filter(item =>
          item.status === "Waiting" &&
          !knownRequestIds.has(item.id) &&
          upcomingStops.has(item.stop)
        );
        requests.forEach(item => knownRequestIds.add(item.id));
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          newRequests.forEach(item => {
            new Notification("Pickup waiting ahead", { body: `${item.passengerName || "A passenger"} is waiting at ${item.stop}.` });
          });
        }
      } catch (error) {
        console.error("Driver pickup notification polling failed:", error);
      }
    };
    poll();
    interval = window.setInterval(poll, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);
  return null;
}

function App() {
  const [authenticated,setAuthenticated]=useState(false);
  const [role,setRole]=useState("passenger");
  const [user,setUser]=useState(null);
  const [page,setPage]=useState("Live routes");
  const [sessionError,setSessionError]=useState("");
  const enter=(nextRole,nextUser)=>{setRole(nextRole);setUser(nextUser);setAuthenticated(true);setSessionError("");setPage(nextRole==="passenger"?"Live routes":nextRole==="driver"?"Overview":"Dashboard")};
  useEffect(()=>{
    const token=localStorage.getItem("pux_token");
    if(!token)return undefined;
    let active=true;
    api("/me").then(result=>{
      if(!active||!result.user)return;
      setRole(result.user.role);
      setUser(result.user);
      setAuthenticated(true);
    }).catch(error=>{
      if(error.status===401){localStorage.removeItem("pux_token");setSessionError("Your session expired. Please sign in again.");}
      else setSessionError(error.message);
    });
    return ()=>{active=false};
  },[]);
  useEffect(()=>{if(role==="passenger")setPage("Live routes");if(role==="driver")setPage("Overview");if(role==="admin")setPage("Dashboard")},[role]);
  const signOut=()=>{localStorage.removeItem("pux_token");setAuthenticated(false);setUser(null);setRole("passenger");setPage("Live routes");setSessionError("")};
  if(!authenticated) return <AuthScreen onEnter={enter} sessionError={sessionError}/>;
  return <>{role === "driver" && <DriverPickupNotifier/>}<div className="appShell"><Sidebar role={role} page={page} setPage={setPage} onSignOut={signOut}/><main className="content"><Topbar user={user} role={role} page={page} setPage={setPage}/><div className="pageContent">{role==="passenger"&&page==="Live routes"?<PassengerDashboard setPage={setPage}/>:role==="driver"&&page==="Overview"?<DriverDashboard/>:role==="admin"&&page==="Dashboard"?<AdminDashboard setPage={setPage}/>:<FeaturePage page={page} role={role}/>}</div></main></div></>;
}

createRoot(document.getElementById("root")).render(<App />);
