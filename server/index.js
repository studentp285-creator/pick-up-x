import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { closeDatabase, initializeDatabase, store } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const secret = process.env.JWT_SECRET;
if (!secret) {
  throw new Error("JWT_SECRET is required. Configure a long, random signing secret before starting Pick Up X.");
}
const app = express();

app.use((req, res, next) => {
  res.setHeader("Alt-Svc", "clear");
  next();
});
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const routes = [
  { id: "town-kabanana", name: "Town – Kabanana", code: "T-K", from: "Town", to: "Kabanana", distance: "14.8 km", fare: "K15", demand: "High", status: "Active", stops: ["Town Centre", "Cairo Road", "Kulima Towers", "Northmead", "Chilenje", "Munali", "Kabanana"] },
  { id: "town-chilenje", name: "Town – Chilenje", code: "T-C", from: "Town", to: "Chilenje", distance: "11.2 km", fare: "K12", demand: "Medium", status: "Active", stops: ["Town Centre", "Freedom Way", "Cairo Road", "Arcades", "Kamwala", "Chilenje"] },
  { id: "town-kamwala", name: "Town – Kamwala", code: "T-KA", from: "Town", to: "Kamwala", distance: "6.4 km", fare: "K8", demand: "High", status: "Active", stops: ["Town Centre", "Railway Station", "Lumumba Road", "Kamwala"] },
  { id: "cbd-matero", name: "CBD – Matero", code: "C-M", from: "CBD", to: "Matero", distance: "9.7 km", fare: "K10", demand: "Medium", status: "Active", stops: ["CBD", "Intercity", "Nkrumah", "Matero"] }
];

const newId = prefix => `${prefix}-${randomUUID()}`;
const busCapacity = bus => {
  const [legacyOnboard, legacyTotal] = String(bus.capacity || "0/0").split("/").map(Number);
  const total = Number.isInteger(bus.capacityTotal) ? bus.capacityTotal : Number.isInteger(legacyTotal) ? legacyTotal : 0;
  const onboard = Number.isInteger(bus.passengersOnboard) ? bus.passengersOnboard : Number.isInteger(legacyOnboard) ? legacyOnboard : 0;
  return { total, onboard };
};
const withBusStatus = bus => {
  if (!bus) return null;
  const { total, onboard } = busCapacity(bus);
  const full = bus.full === true || (total > 0 && onboard >= total);
  return { ...bus, capacityTotal: total, passengersOnboard: onboard, full, capacity: `${onboard}/${total || "—"}` };
};
const hasFreshBusLocation = bus => {
  const updatedAt = Date.parse(bus?.locationUpdatedAt || "");
  const age = Date.now() - updatedAt;
  const lat = Number(bus?.lat);
  const lng = Number(bus?.lng);
  return Number.isFinite(updatedAt) && age >= 0 && age <= 120000 &&
    Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lng) && lng >= -180 && lng <= 180;
};
const isValidDate = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const destinationCache = new Map();
let destinationRequestQueue = Promise.resolve();
let lastDestinationRequestAt = 0;

const searchDestination = query => {
  const cacheKey = query.toLocaleLowerCase("en");
  const cached = destinationCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.place);

  const request = destinationRequestQueue.then(async () => {
    const queuedCache = destinationCache.get(cacheKey);
    if (queuedCache && queuedCache.expiresAt > Date.now()) return queuedCache.place;

    const wait = 1000 - (Date.now() - lastDestinationRequestAt);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    lastDestinationRequestAt = Date.now();

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("countrycodes", "zm");
    url.searchParams.set("limit", "1");
    url.searchParams.set("q", query);
    const response = await fetch(url, {
      headers: { "User-Agent": "PickUpX/1.0", "Accept-Language": "en" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`Destination provider returned ${response.status}`);
    const results = await response.json();
    const first = Array.isArray(results) ? results[0] : null;
    const place = first ? {
      name: String(first.display_name || ""),
      lat: Number(first.lat),
      lng: Number(first.lon)
    } : null;
    if (place && (!place.name || !Number.isFinite(place.lat) || !Number.isFinite(place.lng))) {
      throw new Error("Destination provider returned invalid coordinates");
    }

    destinationCache.set(cacheKey, {
      place,
      expiresAt: Date.now() + (place ? 24 * 60 * 60 * 1000 : 10 * 60 * 1000)
    });
    if (destinationCache.size > 500) destinationCache.delete(destinationCache.keys().next().value);
    return place;
  });
  destinationRequestQueue = request.then(() => undefined, () => undefined);
  return request;
};

const publicUser = user => {
  if (!user) return null;
  const { password, ...safe } = user;
  return safe;
};

const auth = (req, res, next) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    req.user = jwt.verify(token, secret);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session" });
  }
};

const allow = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: "You do not have permission for this action" });
  next();
};
const verifiedDriver = async (req, res, next) => {
  const user = await store.find("users", req.user.id);
  if (!user || user.verified !== true) return res.status(403).json({ error: "Driver verification is pending" });
  next();
};

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "Pick Up X API", timestamp: new Date().toISOString() }));

app.get("/api/map/search", async (req, res) => {
  const query = String(req.query.q || "").trim();
  if (query.length < 2 || query.length > 120) {
    return res.status(400).json({ error: "Search text must be between 2 and 120 characters" });
  }
  try {
    res.json({ place: await searchDestination(query) });
  } catch (error) {
    console.error("Destination search failed:", error);
    res.status(502).json({ error: "Destination search is temporarily unavailable" });
  }
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, phone, password, role = "passenger" } = req.body;
  if (!name || !email || !phone || !password) return res.status(400).json({ error: "Name, email, phone and password are required" });
  if (role === "admin") return res.status(403).json({ error: "Administrator accounts require approval" });
  if ((await store.list("users", { email: String(email).toLowerCase() })).length) return res.status(409).json({ error: "An account with this email already exists" });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });
  const user = { id: newId("usr"), name, email: email.toLowerCase(), phone, password: await bcrypt.hash(password, 10), role, status: "Active", avatar: name.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase(), verified: role === "passenger" ? true : false, createdAt: new Date().toISOString() };
  await store.insert("users", user);
  const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, secret, { expiresIn: "7d" });
  res.status(201).json({ token, user: publicUser(user) });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const user = (await store.list("users", { email: String(email || "").toLowerCase() }))[0];
  if (!user || !(await bcrypt.compare(password || "", user.password))) return res.status(401).json({ error: "Incorrect email or password" });
  if (user.status !== "Active") return res.status(403).json({ error: "This account is suspended or inactive" });
  const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, secret, { expiresIn: "7d" });
  res.json({ token, user: publicUser(user) });
});

app.post("/api/auth/recover", async (req, res) => {
  await store.list("users", { email: String(req.body.email || "").toLowerCase() });
  res.json({ message: "If the account exists, recovery instructions have been sent." });
});

app.get("/api/me", auth, async (req, res) => res.json({ user: publicUser(await store.find("users", req.user.id)) }));
app.get("/api/me/verification", auth, allow("driver"), async (req, res) => {
  const user = await store.find("users", req.user.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({
    verified: user.verified === true,
    status: user.verified === true ? "approved" : user.verificationStatus || "not_submitted",
    details: user.verification || null,
    reviewNote: user.verificationReviewNote || ""
  });
});
app.post("/api/me/verification", auth, allow("driver"), async (req, res) => {
  const fields = {
    legalName: String(req.body.legalName || "").trim(),
    nationalId: String(req.body.nationalId || "").trim(),
    licenseNumber: String(req.body.licenseNumber || "").trim(),
    licenseExpiry: String(req.body.licenseExpiry || "").trim(),
    vehiclePlate: String(req.body.vehiclePlate || "").trim().toUpperCase(),
    vehicleMakeModel: String(req.body.vehicleMakeModel || "").trim()
  };
  if (fields.legalName.length < 2 || fields.legalName.length > 100 ||
      fields.nationalId.length < 5 || fields.nationalId.length > 40 ||
      fields.licenseNumber.length < 3 || fields.licenseNumber.length > 40 ||
      fields.vehiclePlate.length < 3 || fields.vehiclePlate.length > 32 ||
      fields.vehicleMakeModel.length < 2 || fields.vehicleMakeModel.length > 100) {
    return res.status(400).json({ error: "Complete each identity and vehicle field using valid details" });
  }
  const expiry = new Date(`${fields.licenseExpiry}T00:00:00.000Z`);
  const today = new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.licenseExpiry) ||
      !Number.isFinite(expiry.getTime()) ||
      expiry.toISOString().slice(0, 10) !== fields.licenseExpiry ||
      fields.licenseExpiry < today) {
    return res.status(400).json({ error: "Enter a valid, unexpired driver’s license expiry date" });
  }
  const user = await store.find("users", req.user.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  const updated = await store.update("users", user.id, {
    verification: { ...fields, submittedAt: new Date().toISOString() },
    verificationStatus: "pending",
    verificationReviewNote: "",
    verified: false
  });
  res.json({
    verified: updated.verified === true,
    status: updated.verificationStatus,
    details: updated.verification,
    reviewNote: updated.verificationReviewNote || ""
  });
});
app.patch("/api/me", auth, async (req, res) => {
  const currentUser = await store.find("users", req.user.id);
  if (!currentUser) return res.status(404).json({ error: "User not found" });
  const changes = {};
  if (req.body.name !== undefined) {
    const name = String(req.body.name).trim();
    if (name.length < 2 || name.length > 100) return res.status(400).json({ error: "Name must be between 2 and 100 characters" });
    changes.name = name;
  }
  if (req.body.phone !== undefined) {
    const phone = String(req.body.phone).trim();
    if (phone.length < 7 || phone.length > 24) return res.status(400).json({ error: "Enter a valid phone number" });
    changes.phone = phone;
  }
  if (req.body.preferences !== undefined) {
    if (!req.body.preferences || typeof req.body.preferences !== "object" || Array.isArray(req.body.preferences)) {
      return res.status(400).json({ error: "Preferences must be an object" });
    }
    const allowedPreferences = ["shareLiveLocation", "tripNotifications", "emergencyNotifications", "routeRecommendations"];
    const preferences = { ...(currentUser.preferences || {}) };
    for (const [key, value] of Object.entries(req.body.preferences)) {
      if (!allowedPreferences.includes(key) || typeof value !== "boolean") {
        return res.status(400).json({ error: "A preference name or value is invalid" });
      }
      preferences[key] = value;
    }
    changes.preferences = preferences;
  }
  if (!Object.keys(changes).length) return res.status(400).json({ error: "No supported profile changes were supplied" });
  res.json({ user: publicUser(await store.update("users", currentUser.id, changes)) });
});

app.get("/api/routes", (_req, res) => res.json(routes));
app.get("/api/routes/:id", (req, res) => {
  const route = routes.find(item => item.id === req.params.id);
  if (!route) return res.status(404).json({ error: "Route not found" });
  res.json(route);
});

app.get("/api/buses", async (req, res) => {
  res.json((await store.list("buses", req.query.routeId ? { routeId: req.query.routeId } : {})).map(withBusStatus));
});

app.post("/api/buses", auth, allow("admin"), async (req, res) => {
  const plate = String(req.body.plate || "").trim().toUpperCase();
  const driverId = String(req.body.driverId || "").trim();
  const routeId = String(req.body.routeId || "").trim();
  const seats = Number(req.body.seats);
  if (!plate || plate.length > 32) return res.status(400).json({ error: "Enter a valid vehicle registration" });
  if (!routes.some(route => route.id === routeId)) return res.status(400).json({ error: "Choose a valid route" });
  if (!Number.isInteger(seats) || seats < 1 || seats > 100) return res.status(400).json({ error: "Vehicle seats must be between 1 and 100" });
  const driver = await store.find("users", driverId);
  if (!driver || driver.role !== "driver") return res.status(400).json({ error: "Choose an existing driver account" });
  if (driver.verified !== true || driver.status !== "Active") return res.status(400).json({ error: "Choose an active, verified driver" });
  if (driver.verification && driver.verification.vehiclePlate !== plate) {
    return res.status(400).json({ error: "Vehicle registration must match the driver's submitted verification details" });
  }
  if ((await store.list("buses", { plate })).length) return res.status(409).json({ error: "A bus with this registration already exists" });
  if ((await store.list("buses", { driverId })).length) return res.status(409).json({ error: "This driver already has an assigned bus" });
  const bus = {
    id: newId("bus"),
    routeId,
    plate,
    driverId: driver.id,
    driverName: driver.name,
    lat: null,
    lng: null,
    progress: 0,
    accepting: false,
    capacity: `0/${seats}`,
    capacityTotal: seats,
    passengersOnboard: 0,
    full: false,
    currentStop: routes.find(route => route.id === routeId).stops[0],
    eta: null,
    status: "Not reporting",
    locationUpdatedAt: null
  };
  await store.insert("buses", bus);
  res.status(201).json(withBusStatus(bus));
});

app.get("/api/me/bus", auth, allow("driver"), verifiedDriver, async (req, res) => {
  const bus = (await store.list("buses", { driverId: req.user.id }))[0] || null;
  res.json({ bus: withBusStatus(bus) });
});

app.patch("/api/me/bus", auth, allow("driver"), verifiedDriver, async (req, res) => {
  const bus = (await store.list("buses", { driverId: req.user.id }))[0];
  if (!bus) return res.status(404).json({ error: "No bus is assigned to this driver" });
  const changes = {};
  if (typeof req.body.accepting === "boolean") {
    if (req.body.accepting && withBusStatus(bus).full) {
      return res.status(409).json({ error: "The bus is full. Update capacity before accepting pickups." });
    }
    if (req.body.accepting && !hasFreshBusLocation(bus)) {
      return res.status(409).json({ error: "Share a current bus location before accepting pickups." });
    }
    changes.accepting = req.body.accepting;
    changes.status = req.body.accepting ? "On route" : "Not accepting pickups";
  }
  if (typeof req.body.full === "boolean") {
    changes.full = req.body.full;
    if (req.body.full) {
      changes.accepting = false;
      changes.status = "Full";
    } else if (bus.status === "Full") {
      changes.status = hasFreshBusLocation(bus) ? "On route" : "Not accepting pickups";
    }
  }
  if (req.body.passengersOnboard !== undefined) {
    const count = Number(req.body.passengersOnboard);
    const { total } = busCapacity(bus);
    if (!Number.isInteger(count) || count < 0 || !total || count > total) {
      return res.status(400).json({ error: "Passenger count must be between zero and the vehicle capacity" });
    }
    changes.passengersOnboard = count;
    changes.capacity = `${count}/${total}`;
    if (count >= total) {
      changes.full = true;
      changes.accepting = false;
      changes.status = "Full";
    }
  }
  if (req.body.routeId !== undefined) {
    const selectedRoute = routes.find(route => route.id === req.body.routeId);
    if (!selectedRoute) return res.status(400).json({ error: "Choose a valid route" });
    if (req.body.routeId !== bus.routeId) {
      const activePickups = (await store.list("waiting", { routeId: bus.routeId }))
        .some(item => ["Accepted", "Picked up"].includes(item.status) && (!item.busId || item.busId === bus.id));
      if (activePickups) return res.status(409).json({ error: "Complete active pickups before changing routes" });
    }
    changes.routeId = req.body.routeId;
    changes.currentStop = selectedRoute.stops[0];
  }
  if (req.body.currentStop !== undefined) {
    const selectedRouteId = changes.routeId || bus.routeId;
    const selectedRoute = routes.find(route => route.id === selectedRouteId);
    if (!selectedRoute?.stops.includes(req.body.currentStop)) {
      return res.status(400).json({ error: "Choose a stop on the selected route" });
    }
    changes.currentStop = req.body.currentStop;
  }
  if (req.body.lat !== undefined || req.body.lng !== undefined) {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({ error: "A valid latitude and longitude are required" });
    }
    changes.lat = lat;
    changes.lng = lng;
    changes.locationUpdatedAt = new Date().toISOString();
    if (!bus.full && !changes.full) changes.status = "On route";
  }
  if (!Object.keys(changes).length) return res.status(400).json({ error: "No supported bus changes were supplied" });
  const updated = await store.update("buses", bus.id, changes);
  res.json(withBusStatus(updated));
});

app.patch("/api/buses/:id/location", auth, allow("driver", "admin"), async (req, res) => {
  const bus = await store.find("buses", req.params.id);
  if (!bus) return res.status(404).json({ error: "Bus not found" });
  if (req.user.role === "driver" && bus.driverId !== req.user.id) {
    return res.status(403).json({ error: "You can only update your assigned bus" });
  }
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return res.status(400).json({ error: "A valid latitude and longitude are required" });
  }
  res.json(await store.update("buses", bus.id, { lat, lng, locationUpdatedAt: new Date().toISOString() }));
});

app.post("/api/waiting", auth, allow("passenger"), async (req, res) => {
  if (!routes.some(route => route.id === req.body.routeId)) return res.status(400).json({ error: "Choose a valid route" });
  if (typeof req.body.stop !== "string" || !req.body.stop.trim()) return res.status(400).json({ error: "Choose a pickup stop" });
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return res.status(400).json({ error: "A valid pickup location is required" });
  }
  const openRequest = (await store.list("waiting", { passengerId: req.user.id, routeId: req.body.routeId })).find(item => item.status === "Waiting");
  if (openRequest) return res.status(409).json({ error: "You already have an active pickup request for this route" });
  const waiting = { id: newId("wait"), passengerId: req.user.id, passengerName: req.user.name, routeId: req.body.routeId, stop: req.body.stop.trim(), lat, lng, status: "Waiting", createdAt: new Date().toISOString() };
  await store.insert("waiting", waiting);
  res.status(201).json(waiting);
});

app.get("/api/waiting", auth, async (req, res) => {
  if (!["passenger", "driver", "admin"].includes(req.user.role)) return res.status(403).json({ error: "You do not have permission for this action" });
  const filters = req.user.role === "passenger" ? { passengerId: req.user.id } : {};
  if (req.user.role === "driver") {
    const user = await store.find("users", req.user.id);
    if (!user || user.verified !== true) return res.status(403).json({ error: "Driver verification is pending" });
    const bus = (await store.list("buses", { driverId: req.user.id }))[0];
    if (!bus) return res.json([]);
    filters.routeId = bus.routeId;
    if (req.query.routeId && req.query.routeId !== bus.routeId) return res.status(403).json({ error: "You can only view pickup requests on your assigned route" });
  } else if (req.user.role === "admin" && req.query.routeId) {
    filters.routeId = req.query.routeId;
  }
  res.json(await store.list("waiting", filters));
});

app.patch("/api/waiting/:id", auth, async (req, res) => {
  const waiting = await store.find("waiting", req.params.id);
  if (!waiting) return res.status(404).json({ error: "Pickup record not found" });
  if (req.user.role === "passenger" && waiting.passengerId !== req.user.id) {
    return res.status(403).json({ error: "You can only cancel your own pickup request" });
  }
  const validStatuses = ["Waiting", "Accepted", "Picked up", "Completed", "Cancelled"];
  if (!validStatuses.includes(req.body.status)) return res.status(400).json({ error: "Choose a valid pickup status" });
  if (req.user.role === "passenger" && req.body.status !== "Cancelled") {
    return res.status(403).json({ error: "Passengers can only cancel their own pickup request" });
  }
  let driverBus = null;
  if (req.user.role === "driver") {
    const user = await store.find("users", req.user.id);
    if (!user || user.verified !== true) return res.status(403).json({ error: "Driver verification is pending" });
    driverBus = (await store.list("buses", { driverId: req.user.id }))[0];
    if (!driverBus || driverBus.routeId !== waiting.routeId) return res.status(403).json({ error: "You can only manage pickups on your assigned route" });
    const driverTransitions = { Waiting: ["Accepted"], Accepted: ["Picked up"], "Picked up": ["Completed"] };
    if (!driverTransitions[waiting.status]?.includes(req.body.status)) {
      return res.status(409).json({ error: "This pickup request cannot move to that status" });
    }
    if (req.body.status === "Accepted" && (!driverBus.accepting || withBusStatus(driverBus).full)) {
      return res.status(409).json({ error: "Turn on pickup availability and ensure the bus is not full before accepting requests" });
    }
    if (req.body.status === "Picked up") {
      const { total, onboard } = busCapacity(driverBus);
      if (!total || onboard >= total) return res.status(409).json({ error: "The vehicle has no available seats" });
      const nextOnboard = onboard + 1;
      const changes = {
        passengersOnboard: nextOnboard,
        capacity: `${nextOnboard}/${total}`
      };
      if (nextOnboard >= total) {
        changes.full = true;
        changes.accepting = false;
        changes.status = "Full";
      }
      await store.update("buses", driverBus.id, changes);
    } else if (req.body.status === "Completed") {
      const { total, onboard } = busCapacity(driverBus);
      const nextOnboard = Math.max(0, onboard - 1);
      await store.update("buses", driverBus.id, {
        passengersOnboard: nextOnboard,
        capacity: `${nextOnboard}/${total || "—"}`
      });
    }
  }
  if (req.user.role === "passenger" && waiting.status !== "Waiting") {
    return res.status(409).json({ error: "Only a waiting request can be cancelled" });
  }
  const changes = { status: req.body.status, updatedAt: new Date().toISOString() };
  if (req.user.role === "driver" && req.body.status === "Accepted") {
    changes.driverId = req.user.id;
    changes.busId = driverBus.id;
    changes.acceptedAt = new Date().toISOString();
  }
  res.json(await store.update("waiting", waiting.id, changes));
});

app.get("/api/users", auth, allow("admin"), async (_req, res) => res.json((await store.list("users")).map(publicUser)));
app.patch("/api/users/:id/status", auth, allow("admin"), async (req, res) => {
  const user = await store.find("users", req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  if (!["Active", "Suspended"].includes(req.body.status)) return res.status(400).json({ error: "Choose Active or Suspended" });
  res.json(publicUser(await store.update("users", user.id, { status: req.body.status })));
});
app.patch("/api/users/:id/verification", auth, allow("admin"), async (req, res) => {
  const user = await store.find("users", req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.role !== "driver") return res.status(400).json({ error: "Only driver accounts require verification" });
  if (typeof req.body.verified !== "boolean") return res.status(400).json({ error: "Verification status must be true or false" });
  if (req.body.verified && !user.verification) {
    return res.status(409).json({ error: "The driver must submit identity and vehicle details before approval" });
  }
  const reviewNote = String(req.body.reviewNote || "").trim();
  if (reviewNote.length > 500) return res.status(400).json({ error: "Review notes must be 500 characters or fewer" });
  res.json(publicUser(await store.update("users", user.id, {
    verified: req.body.verified,
    verificationStatus: req.body.verified ? "approved" : "changes_requested",
    verificationReviewNote: req.body.verified ? "" : reviewNote || "Please update your identity or vehicle details and resubmit.",
    verificationReviewedAt: new Date().toISOString()
  })));
});

app.get("/api/subscriptions", auth, allow("admin", "driver"), async (req, res) => {
  const filters = req.user.role === "driver" ? { driverId: req.user.id } : {};
  res.json(await store.list("subscriptions", filters));
});

app.post("/api/subscriptions", auth, allow("admin"), async (req, res) => {
  const driverId = String(req.body.driverId || "").trim();
  const packageId = String(req.body.packageId || "").trim();
  const startDate = req.body.startDate || new Date().toISOString().slice(0, 10);
  if (!isValidDate(startDate) || startDate !== new Date().toISOString().slice(0, 10)) {
    return res.status(400).json({ error: "New administrator-granted subscriptions must start today" });
  }
  const driver = await store.find("users", driverId);
  if (!driver || driver.role !== "driver" || driver.verified !== true || driver.status !== "Active") {
    return res.status(400).json({ error: "Choose an active, verified driver" });
  }
  const pkg = await store.find("packages", packageId);
  if (!pkg || pkg.active !== true) return res.status(400).json({ error: "Choose an active subscription package" });
  if ((await store.list("subscriptions", { driverId })).some(item => item.status === "Active")) {
    return res.status(409).json({ error: "This driver already has an active subscription" });
  }
  const endDate = new Date(`${startDate}T00:00:00.000Z`);
  endDate.setUTCDate(endDate.getUTCDate() + pkg.periodDays);
  const subscription = {
    id: newId("sub"),
    driverId: driver.id,
    driverName: driver.name,
    packageId: pkg.id,
    packageName: pkg.name,
    amount: Number(pkg.price),
    status: "Active",
    startDate,
    endDate: endDate.toISOString().slice(0, 10),
    paymentStatus: "Not recorded",
    assignedBy: req.user.id,
    createdAt: new Date().toISOString()
  };
  await store.insert("subscriptions", subscription);
  res.status(201).json(subscription);
});
app.patch("/api/subscriptions/:id", auth, allow("admin"), async (req, res) => {
  const subscription = await store.find("subscriptions", req.params.id);
  if (!subscription) return res.status(404).json({ error: "Subscription not found" });
  if (!["Active", "Expired", "Cancelled"].includes(req.body.status)) {
    return res.status(400).json({ error: "Choose Active, Expired, or Cancelled" });
  }
  if (req.body.status === "Active" && (await store.list("subscriptions", { driverId: subscription.driverId }))
    .some(item => item.id !== subscription.id && item.status === "Active")) {
    return res.status(409).json({ error: "This driver already has another active subscription" });
  }
  res.json(await store.update("subscriptions", subscription.id, { status: req.body.status, updatedAt: new Date().toISOString() }));
});

app.get("/api/packages", async (_req, res) => res.json(await store.list("packages")));
app.patch("/api/packages/:id", auth, allow("admin"), async (req, res) => {
  const pkg = await store.find("packages", req.params.id);
  if (!pkg) return res.status(404).json({ error: "Package not found" });
  const changes = {};
  if (req.body.name !== undefined) {
    const name = String(req.body.name).trim();
    if (name.length < 2 || name.length > 80) return res.status(400).json({ error: "Package name must be between 2 and 80 characters" });
    changes.name = name;
  }
  if (req.body.periodDays !== undefined) {
    const periodDays = Number(req.body.periodDays);
    if (!Number.isInteger(periodDays) || periodDays < 1 || periodDays > 366) return res.status(400).json({ error: "Package duration must be between 1 and 366 days" });
    changes.periodDays = periodDays;
  }
  if (req.body.price !== undefined) {
    const price = Number(req.body.price);
    if (!Number.isFinite(price) || price < 0 || price > 1000000) return res.status(400).json({ error: "Package price must be between 0 and 1,000,000" });
    changes.price = price;
  }
  if (req.body.active !== undefined) {
    if (typeof req.body.active !== "boolean") return res.status(400).json({ error: "Package availability must be true or false" });
    changes.active = req.body.active;
  }
  if (!Object.keys(changes).length) return res.status(400).json({ error: "No supported package changes were supplied" });
  res.json(await store.update("packages", pkg.id, changes));
});
app.post("/api/packages", auth, allow("admin"), async (req, res) => {
  const name = String(req.body.name || "").trim();
  const periodDays = Number(req.body.periodDays);
  const price = Number(req.body.price);
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: "Package name must be between 2 and 80 characters" });
  if (!Number.isInteger(periodDays) || periodDays < 1 || periodDays > 366) return res.status(400).json({ error: "Package duration must be between 1 and 366 days" });
  if (!Number.isFinite(price) || price < 0 || price > 1000000) return res.status(400).json({ error: "Package price must be between 0 and 1,000,000" });
  const pkg = { id: newId("pkg"), name, periodDays, price, active: true, createdAt: new Date().toISOString() };
  await store.insert("packages", pkg);
  res.status(201).json(pkg);
});

app.get("/api/payments", auth, allow("admin", "driver"), async (req, res) => {
  const filters = req.user.role === "driver" ? { driverId: req.user.id } : {};
  res.json(await store.list("payments", filters));
});

app.post("/api/payments", auth, allow("driver"), async (req, res) => {
  res.status(503).json({ error: "Airtel Money checkout is unavailable until merchant API credentials and provider configuration are added." });
});

app.post("/api/reports", auth, async (req, res) => {
  const description = String(req.body.description || "").trim();
  if (description.length < 5 || description.length > 2000) return res.status(400).json({ error: "Report details must be between 5 and 2000 characters" });
  const report = { id: newId("report"), reporterId: req.user.id, reporterName: req.user.name, description, status: "Open", createdAt: new Date().toISOString() };
  await store.insert("reports", report);
  res.status(201).json(report);
});

app.get("/api/reports", auth, allow("admin"), async (_req, res) => res.json(await store.list("reports")));
app.patch("/api/reports/:id", auth, allow("admin"), async (req, res) => {
  const report = await store.find("reports", req.params.id);
  if (!report) return res.status(404).json({ error: "Report not found" });
  if (!["Open", "Reviewed", "Closed"].includes(req.body.status)) return res.status(400).json({ error: "Choose Open, Reviewed, or Closed" });
  res.json(await store.update("reports", report.id, { status: req.body.status, updatedAt: new Date().toISOString() }));
});

app.get("/api/lost-found", auth, async (_req, res) => res.json(await store.list("lostFound")));
app.post("/api/lost-found", auth, async (req, res) => {
  const item = { id: newId("lost"), reporterId: req.user.id, status: "Reported", createdAt: new Date().toISOString(), ...req.body };
  await store.insert("lostFound", item);
  res.status(201).json(item);
});

app.post("/api/ratings", auth, allow("passenger"), async (req, res) => {
  const score = Number(req.body.score);
  const comment = String(req.body.comment || "").trim();
  if (!Number.isInteger(score) || score < 1 || score > 5) return res.status(400).json({ error: "Choose a rating from 1 to 5" });
  if (comment.length > 1000) return res.status(400).json({ error: "Rating comment must be 1000 characters or fewer" });
  const rating = { id: newId("rate"), passengerId: req.user.id, score, comment, busId: req.body.busId || null, createdAt: new Date().toISOString() };
  await store.insert("ratings", rating);
  res.status(201).json(rating);
});

app.get("/api/ratings", async (_req, res) => res.json(await store.list("ratings")));

app.post("/api/sos", auth, async (req, res) => {
  const alert = { id: newId("sos"), userId: req.user.id, name: req.user.name, status: "Open", createdAt: new Date().toISOString() };
  if (req.body.description !== undefined) alert.description = String(req.body.description).trim().slice(0, 1000);
  if (req.body.lat !== undefined || req.body.lng !== undefined) {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({ error: "A valid latitude and longitude are required" });
    }
    alert.lat = lat;
    alert.lng = lng;
  }
  await store.insert("sos", alert);
  res.status(201).json(alert);
});

app.get("/api/sos", auth, allow("admin"), async (_req, res) => res.json(await store.list("sos")));
app.patch("/api/sos/:id", auth, allow("admin"), async (req, res) => {
  const alert = await store.find("sos", req.params.id);
  if (!alert) return res.status(404).json({ error: "SOS alert not found" });
  if (!["Open", "Acknowledged", "Resolved"].includes(req.body.status)) {
    return res.status(400).json({ error: "Choose Open, Acknowledged, or Resolved" });
  }
  res.json(await store.update("sos", alert.id, { status: req.body.status, updatedAt: new Date().toISOString() }));
});
app.get("/api/admin/announcements", auth, allow("admin"), async (_req, res) => {
  res.json(await store.list("announcements"));
});
app.get("/api/announcements", async (_req, res) => res.json(await store.list("announcements", { active: true })));
app.post("/api/announcements", auth, allow("admin"), async (req, res) => {
  const title = String(req.body.title || "").trim();
  const message = String(req.body.message || "").trim();
  if (!title || title.length > 120 || !message || message.length > 2000) {
    return res.status(400).json({ error: "Enter a title (up to 120 characters) and message (up to 2000 characters)" });
  }
  const announcement = { id: newId("ann"), title, message, active: true, createdAt: new Date().toISOString() };
  await store.insert("announcements", announcement);
  res.status(201).json(announcement);
});
app.patch("/api/announcements/:id", auth, allow("admin"), async (req, res) => {
  const announcement = await store.find("announcements", req.params.id);
  if (!announcement) return res.status(404).json({ error: "Announcement not found" });
  if (typeof req.body.active !== "boolean") return res.status(400).json({ error: "Announcement status must be true or false" });
  res.json(await store.update("announcements", announcement.id, {
    active: req.body.active,
    updatedAt: new Date().toISOString()
  }));
});

app.get("/api/analytics", auth, allow("admin"), async (_req, res) => {
  const [users, subscriptions, payments, reports, buses, waiting] = await Promise.all([
    store.list("users"),
    store.list("subscriptions"),
    store.list("payments"),
    store.list("reports"),
    store.list("buses"),
    store.list("waiting")
  ]);
  const passengers = users.filter(user => user.role === "passenger").length;
  const drivers = users.filter(user => user.role === "driver").length;
  const activeSubscriptions = subscriptions.filter(item => item.status === "Active").length;
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const revenue = payments.filter(item => {
    const paidAt = Date.parse(item.paidAt || item.date || item.createdAt || "");
    return item.status === "Paid" && Number.isFinite(paidAt) && paidAt >= monthStart.getTime();
  }).reduce((sum, item) => sum + (Number.isFinite(Number(item.amount)) ? Number(item.amount) : 0), 0);
  const openWaiting = waiting.filter(item => item.status === "Waiting");
  res.json({
    totalPassengers: passengers,
    totalDrivers: drivers,
    activeSubscriptions,
    monthlyRevenue: revenue,
    outstanding: subscriptions.filter(item => item.status !== "Active").length,
    activeRoutes: routes.filter(route => route.status === "Active").length,
    openReports: reports.filter(item => item.status !== "Closed").length,
    liveBuses: buses.filter(bus => {
      const locationUpdatedAt = Date.parse(bus.locationUpdatedAt || "");
      const age = Date.now() - locationUpdatedAt;
      const lat = Number(bus.lat);
      const lng = Number(bus.lng);
      return Number.isFinite(locationUpdatedAt) && age >= 0 && age <= 120000 &&
        Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180;
    }).length,
    popularRoutes: routes.map(route => ({
      id: route.id,
      name: route.name,
      activity: openWaiting.filter(item => item.routeId === route.id).length
    })).sort((a, b) => b.activity - a.activity)
  });
});

const distDir = path.join(__dirname, "..", "dist");
if (fs.existsSync(distDir)) app.use(express.static(distDir));
app.use((req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "API endpoint not found" });
  if (fs.existsSync(distDir)) return res.sendFile(path.join(distDir, "index.html"));
  next();
});
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === "23505") return res.status(409).json({ error: "A record with these details already exists" });
  console.error("Request failed:", error);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT || 4000);
const server = await initializeDatabase().then(() => app.listen(port, () => console.log(`Pick Up X API listening on http://localhost:${port}`))).catch(async error => {
  console.error("Failed to initialize the PostgreSQL database:", error);
  await closeDatabase();
  process.exitCode = 1;
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server?.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  });
}
