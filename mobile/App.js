import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import LocationMap from './LocationMap';
import {
  ActivityIndicator,
  ImageBackground,
  Modal,
  Pressable,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
const API_URL = configuredApiUrl || (__DEV__
  ? (Platform.OS === 'web' ? 'http://localhost:4000' : 'http://10.0.2.2:4000')
  : '');
const isLocalApiUrl = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(configuredApiUrl || '');
const API_URL_INVALID_FOR_PRODUCTION = Boolean(configuredApiUrl && !__DEV__ && !isLocalApiUrl && !/^https:\/\//i.test(configuredApiUrl));

const getStoredToken = () => Platform.OS === 'web'
  ? Promise.resolve(globalThis.localStorage.getItem('pux_token'))
  : SecureStore.getItemAsync('pux_token');
const saveStoredToken = (token) => Platform.OS === 'web'
  ? Promise.resolve(globalThis.localStorage.setItem('pux_token', token))
  : SecureStore.setItemAsync('pux_token', token);
const deleteStoredToken = () => Platform.OS === 'web'
  ? Promise.resolve(globalThis.localStorage.removeItem('pux_token'))
  : SecureStore.deleteItemAsync('pux_token');

let notificationHandler;
const pendingNotifications = [];

export default function App() {
  const { width } = useWindowDimensions();
  const wideLayout = width >= 760;
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('Home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedPickup, setSelectedPickup] = useState(null);

  useEffect(() => {
    if (!API_URL || API_URL_INVALID_FOR_PRODUCTION) {
      setLoading(false);
      return;
    }
    getStoredToken().then(async (savedToken) => {
      if (!savedToken) {
        setLoading(false);
        return;
      }
      try {
        const response = await apiRequest('/api/me', { token: savedToken });
        setToken(savedToken);
        setUser(response.user);
        setTab(response.user.role === 'admin' ? 'Dashboard' : 'Home');
      } catch {
        await deleteStoredToken();
      } finally {
        setLoading(false);
      }
    });
  }, []);

  const signIn = async (credentials) => {
    const response = await apiRequest('/api/auth/login', { method: 'POST', body: credentials });
    await saveStoredToken(response.token);
    setToken(response.token);
    setUser(response.user);
    setTab(response.user.role === 'admin' ? 'Dashboard' : 'Home');
  };

  const register = async (details) => {
    const response = await apiRequest('/api/auth/register', { method: 'POST', body: details });
    await saveStoredToken(response.token);
    setToken(response.token);
    setUser(response.user);
    setTab(response.user.role === 'admin' ? 'Dashboard' : 'Home');
  };

  const signOut = async () => {
    await deleteStoredToken();
    setToken(null);
    setUser(null);
    setTab('Home');
    setMenuOpen(false);
    setSelectedPickup(null);
  };

  return (
    <View style={styles.appRoot}>
      {loading
        ? <View style={styles.center}><ActivityIndicator size="large" color="#77b82a" /></View>
        : !API_URL || API_URL_INVALID_FOR_PRODUCTION
          ? <ConfigError />
          : !token || !user
            ? <AuthScreen onSignIn={signIn} onRegister={register} />
            : <SafeAreaView style={styles.safe}>
              <StatusBar style="dark" />
              <View style={styles.appLayout}>
                {wideLayout && <Sidebar role={user.role} page={tab} setPage={setTab} onSignOut={signOut} />}
                <View style={styles.mainPanel}>
                  <Header user={user} onSignOut={signOut} onMenu={() => setMenuOpen(true)} showMenu={!wideLayout} />
                  {tab === 'Profile'
                    ? <ProfileScreen token={token} user={user} onUpdated={setUser} />
                    : tab === 'Support'
                      ? <SupportScreen token={token} user={user} />
                      : tab === 'Settings'
                        ? <SettingsScreen token={token} user={user} onUpdated={setUser} />
                        : <RoleDashboard
                          role={user.role}
                          token={token}
                          user={user}
                          page={tab}
                          selectedPickup={selectedPickup}
                          onSelectPickup={setSelectedPickup}
                          onRequestPickup={() => setTab('Home')}
                        />}
                </View>
              </View>
              {!wideLayout && <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
                <View style={styles.drawerOverlay}>
                  <Pressable style={styles.drawerScrim} accessibilityLabel="Close navigation" onPress={() => setMenuOpen(false)} />
                  <Sidebar role={user.role} page={tab} setPage={(page) => { setTab(page); setMenuOpen(false); }} onSignOut={signOut} />
                </View>
              </Modal>}
            </SafeAreaView>}
      <NotificationHost />
    </View>
  );
}

async function apiRequest(path, { method = 'GET', body, token } = {}) {
  if (!API_URL) throw new Error('The app service is not available.');
  let authorization = token;
  if (!authorization) {
    authorization = await getStoredToken();
  }
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: `Bearer ${authorization}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error('Could not connect to the service.');
  }
  if (!(response.headers.get('content-type') || '').includes('application/json')) {
    throw new Error('The service returned an unexpected response.');
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The service returned an unexpected response.');
  }
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function ConfigError() {
  return <SafeAreaView style={[styles.safe, styles.authSafe]}>
    <Text style={styles.authTitle}>We’re getting things ready</Text>
    <Text style={styles.cardMeta}>This service is temporarily unavailable. Please try again later.</Text>
  </SafeAreaView>;
}

function getUserFriendlyMessage(message, fallback = 'Something went wrong. Please try again.') {
  if (typeof message !== 'string' || !message.trim()) return fallback;
  const text = message.trim();
  const lowerMessage = text.toLowerCase();

  if (/merchant api credentials|provider configuration/.test(lowerMessage)) {
    return 'Payments are temporarily unavailable. Please try again later.';
  }
  if (/expo_public_api_url|database_url|jwt_secret|postgres|\bsql\b|https?:\/\/|api url|service is not available/.test(lowerMessage)) {
    return 'This service is temporarily unavailable. Please try again later.';
  }
  if (/could not connect|network error|network request failed|failed to fetch|fetch failed|econn|enotfound|etimedout|socket hang up|timed out/.test(lowerMessage)) {
    return 'We’re having trouble connecting right now. Check your internet connection and try again.';
  }
  if (/internal server error|unexpected response|api endpoint not found|service returned|server error|request failed|typeerror|syntaxerror|referenceerror|unexpected token|json parse|native module|stack trace/.test(lowerMessage)) {
    return 'Something went wrong on our end. Please try again shortly.';
  }
  return text;
}

function showMessage(title, message) {
  const normalizedTitle = title || 'Notification';
  const lowerTitle = normalizedTitle.toLowerCase();
  const tone = /could not|failed|invalid|error|unavailable|blocked/.test(lowerTitle)
    ? 'error'
    : /saved|sent|submitted|published|assigned|created|recorded|updated/.test(lowerTitle)
      ? 'success'
      : 'info';
  const notification = { title: normalizedTitle, message: getUserFriendlyMessage(message, ''), tone };
  if (notificationHandler) notificationHandler(notification);
  else pendingNotifications.push(notification);
}

function NotificationHost() {
  const [notifications, setNotifications] = useState([]);
  const notification = notifications[0];

  useEffect(() => {
    const publish = (nextNotification) => setNotifications((current) => [...current, nextNotification]);
    notificationHandler = publish;
    if (pendingNotifications.length) {
      setNotifications(pendingNotifications.splice(0));
    }
    return () => {
      if (notificationHandler === publish) notificationHandler = undefined;
    };
  }, []);

  const dismiss = () => setNotifications((current) => current.slice(1));

  return (
    <Modal visible={Boolean(notification)} transparent animationType="fade" onRequestClose={dismiss}>
      {notification && <View style={styles.notificationOverlay}>
        <View style={styles.notificationCard} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <View style={styles.notificationHeading}>
            <View style={[
              styles.notificationIcon,
              notification.tone === 'error' && styles.notificationIconError,
              notification.tone === 'success' && styles.notificationIconSuccess,
            ]}>
              <Text style={styles.notificationIconText}>
                {notification.tone === 'error' ? '!' : notification.tone === 'success' ? '✓' : 'i'}
              </Text>
            </View>
            <Text style={styles.notificationEyebrow}>
              {notification.tone === 'error' ? 'ACTION NEEDED' : notification.tone === 'success' ? 'ALL SET' : 'PICK UP X'}
            </Text>
          </View>
          <Text style={styles.notificationTitle}>{notification.title}</Text>
          {!!notification.message && <Text style={styles.notificationMessage}>{notification.message}</Text>}
          <Pressable style={styles.notificationButton} onPress={dismiss} accessibilityRole="button">
            <Text style={styles.notificationButtonText}>Got it</Text>
          </Pressable>
        </View>
      </View>}
    </Modal>
  );
}

function useUserLocation() {
  const [location, setLocation] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const locate = async () => {
    setLoading(true);
    setError('');
    setLocation(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        throw new Error(permission.canAskAgain === false
          ? 'Location is blocked for this site. Open the site settings beside the address bar, set Location to Allow, then reload.'
          : 'Allow location access in your browser or device settings to show your position.');
      }
      const fix = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
        mayShowUserSettingsDialog: true,
        ...(Platform.OS === 'web' ? { maximumAge: 0, timeout: 20000 } : {}),
      });
      const fixAge = Date.now() - fix.timestamp;
      if (!Number.isFinite(fix.coords.latitude) || !Number.isFinite(fix.coords.longitude) ||
          !Number.isFinite(fix.coords.accuracy) || fix.coords.accuracy > 250) {
        const accuracy = Number.isFinite(fix.coords.accuracy) ? Math.round(fix.coords.accuracy) : 'unknown';
        throw new Error(`Your device location is only accurate to about ${accuracy} m, so it may show the wrong area. Enable precise location and try again.`);
      }
      if (!Number.isFinite(fix.timestamp) || fixAge < 0 || fixAge > 60000) {
        throw new Error('Your device returned an old location. Turn on device location services and try again.');
      }
      const nextLocation = {
        lat: fix.coords.latitude,
        lng: fix.coords.longitude,
        accuracy: fix.coords.accuracy,
        timestamp: fix.timestamp,
      };
      setLocation(nextLocation);
      return nextLocation;
    } catch (locationError) {
      setError(locationError.message || 'Could not determine your current location.');
      return null;
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { locate(); }, []);
  return { location, error, loading, locate };
}

function CurrentLocationCard({ location, error, loading, onLocate }) {
  return (
    <View style={styles.card}>
      <View style={styles.mapHeading}>
        <View style={styles.mapHeadingText}>
          <Text style={styles.cardTitle}>Your current location</Text>
          <Text style={styles.cardMeta}>
            {loading ? 'Requesting device location…' : location
              ? `GPS accuracy about ${Math.round(location.accuracy)} m`
              : error ? 'Location request failed. See details below.' : 'Tap Locate me to request device location.'}
          </Text>
        </View>
        <Pressable style={styles.mapLocateButton} onPress={onLocate} disabled={loading}>
          <Text style={styles.mapLocateText}>{loading ? 'Locating…' : 'Locate me'}</Text>
        </Pressable>
      </View>
      {!!error && <Text style={styles.errorText}>{error}</Text>}
      <LocationMap latitude={location?.lat} longitude={location?.lng} height={260} />
      {location && <Text style={styles.mapCoordinates}>{location.lat.toFixed(5)}, {location.lng.toFixed(5)}</Text>}
    </View>
  );
}

function AuthScreen({ onSignIn, onRegister }) {
  const { height } = useWindowDimensions();
  const backgroundHeight = Platform.OS === 'web' && typeof window !== 'undefined'
    ? Math.max(height, window.innerHeight)
    : height;
  const [mode, setMode] = useState('signin');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', role: 'passenger' });
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      if (mode === 'signin') {
        await onSignIn({ email: form.email.trim(), password: form.password });
      } else {
        await onRegister({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          password: form.password,
          role: form.role,
        });
      }
    } catch (error) {
      showMessage('Could not continue', error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ImageBackground source={require('./assets/lusaka-bus.jpg')} resizeMode="cover" imageStyle={styles.authBackgroundImage} style={[styles.authBackground, { minHeight: backgroundHeight }]}>
      <View style={styles.authScrim}>
        <SafeAreaView style={[styles.safe, styles.authSafe]}>
          <StatusBar style="light" />
          <View style={styles.brand}>
            <View style={styles.logoMark}><View style={styles.logoDot} /></View>
            <Text style={[styles.brandText, styles.authBrandText]}>PICK UP X</Text>
          </View>
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>{mode === 'signin' ? 'Welcome back' : 'Create account'}</Text>
            {mode === 'register' && (
              <>
                <TextInput style={styles.input} value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="Full name" placeholderTextColor="#8a9484" />
                <TextInput style={styles.input} value={form.phone} onChangeText={(phone) => setForm({ ...form, phone })} placeholder="Phone number" keyboardType="phone-pad" placeholderTextColor="#8a9484" />
                <View style={styles.segment}>
                  {['passenger', 'driver'].map((role) => (
                    <Pressable key={role} style={[styles.segmentButton, form.role === role && styles.segmentActive]} onPress={() => setForm({ ...form, role })}>
                      <Text style={[styles.segmentText, form.role === role && styles.segmentTextActive]}>{role === 'passenger' ? 'Passenger' : 'Driver'}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            <TextInput style={styles.input} value={form.email} onChangeText={(email) => setForm({ ...form, email })} placeholder="Email address" keyboardType="email-address" autoCapitalize="none" placeholderTextColor="#8a9484" />
            <TextInput style={styles.input} value={form.password} onChangeText={(password) => setForm({ ...form, password })} placeholder="Password" secureTextEntry placeholderTextColor="#8a9484" />
            <Pressable style={styles.primaryButton} onPress={submit} disabled={busy}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>{mode === 'signin' ? 'Sign in' : 'Create account'}</Text>}
            </Pressable>
            <Pressable style={styles.linkButton} onPress={() => setMode(mode === 'signin' ? 'register' : 'signin')}>
              <Text style={styles.linkText}>{mode === 'signin' ? 'New to Pick Up X? Create an account' : 'Already have an account? Sign in'}</Text>
            </Pressable>
          </View>
          <Pressable
            style={styles.photoCreditsButton}
            accessibilityRole="button"
            onPress={() => showMessage(
              'Image credits',
              'Background photo by Webster Zulu, from Wikimedia Commons. Licensed under CC BY-SA 4.0.\nhttps://commons.wikimedia.org/wiki/File:A_Rosa_public_bus_in_Lusaka_Zambia.jpg\nhttps://creativecommons.org/licenses/by-sa/4.0/'
            )}
          >
            <Text style={styles.photoCreditsText}>Image credits</Text>
          </Pressable>
        </SafeAreaView>
      </View>
    </ImageBackground>
  );
}

function Header({ user, onSignOut, onMenu, showMenu }) {
  return (
    <View style={styles.header}>
      {showMenu && <Pressable style={styles.menuButton} accessibilityRole="button" accessibilityLabel="Open navigation menu" onPress={onMenu}>
        <View style={styles.menuLine} /><View style={styles.menuLine} /><View style={styles.menuLine} />
      </Pressable>}
      <View>
        <Text style={styles.headerEyebrow}>{user.role.toUpperCase()} PORTAL</Text>
        <Text style={styles.headerTitle}>Pick Up X</Text>
      </View>
      {!showMenu && <Pressable style={styles.signOut} onPress={onSignOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>}
    </View>
  );
}

function pagesForRole(role) {
  if (role === 'passenger') return ['Home', 'Track a bus', 'Nearby stops', 'My journeys', 'Notifications', 'Ratings', 'Profile', 'Support', 'Settings'];
  if (role === 'driver') return ['Home', 'My route', 'Passengers', 'Bus status', 'Verification', 'Subscription', 'Ratings', 'Profile', 'Support', 'Settings'];
  return ['Dashboard', 'Users', 'Drivers', 'Routes', 'Subscriptions', 'Payments', 'Reports', 'Announcements', 'Profile', 'Support', 'Settings'];
}

function Sidebar({ role, page, setPage, onSignOut }) {
  return (
    <View style={styles.sidebar}>
      <View style={styles.sidebarBrand}>
        <View style={styles.logoMark}><View style={styles.logoDot} /></View>
        <View><Text style={styles.sidebarBrandTitle}>PICK UP X</Text><Text style={styles.sidebarRole}>{role.toUpperCase()} PORTAL</Text></View>
      </View>
      <ScrollView style={styles.sidebarNavigation}>
        {pagesForRole(role).map((item) => (
          <Pressable key={item} style={[styles.sidebarItem, page === item && styles.sidebarItemActive]} onPress={() => setPage(item)}>
            <Text style={[styles.sidebarItemText, page === item && styles.sidebarItemTextActive]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable style={styles.sidebarSignOut} onPress={onSignOut}><Text style={styles.sidebarSignOutText}>Sign out</Text></Pressable>
    </View>
  );
}

function RoleDashboard({ role, token, user, page, selectedPickup, onSelectPickup, onRequestPickup }) {
  if (role === 'passenger') {
    if (page === 'Home' || page === 'Live routes') return <PassengerDashboard token={token} selectedPickup={selectedPickup} onSelectPickup={onSelectPickup} />;
    if (page === 'Track a bus') return <LiveBusesScreen token={token} />;
    if (page === 'Nearby stops') return <RoutesScreen token={token} selectedPickup={selectedPickup} onSelectPickup={onSelectPickup} onRequestPickup={onRequestPickup} />;
    if (page === 'My journeys') return <JourneysScreen token={token} />;
    if (page === 'Notifications') return <AnnouncementsScreen />;
    if (page === 'Ratings') return <RatingsScreen token={token} role={role} />;
  }
  if (role === 'driver') {
    if (page === 'Home' || page === 'Overview' || page === 'Passengers' || page === 'Bus status') return <DriverDashboard token={token} page={page} />;
    if (page === 'My route') return <RoutesScreen token={token} driver />;
    if (page === 'Verification') return <VerificationScreen token={token} />;
    if (page === 'Subscription') return <DriverSubscriptionScreen token={token} />;
    if (page === 'Ratings') return <RatingsScreen token={token} role={role} />;
  }
  if (role === 'admin') {
    if (page === 'Home' || page === 'Dashboard') return <AdminDashboard token={token} />;
    if (page === 'Users' || page === 'Drivers') return <AdminUsersScreen token={token} driversOnly={page === 'Drivers'} />;
    if (page === 'Routes') return <AdminRoutesScreen token={token} />;
    if (page === 'Subscriptions') return <AdminSubscriptionsScreen token={token} />;
    if (page === 'Payments') return <AdminPaymentsScreen token={token} />;
    if (page === 'Reports') return <AdminReportsScreen token={token} />;
    if (page === 'Announcements') return <AdminAnnouncementsScreen token={token} />;
  }
  return <View style={styles.content}><Text style={styles.sectionTitle}>{page}</Text><Text style={styles.cardMeta}>This section is not available for your account.</Text></View>;
}

function PassengerDashboard({ token, selectedPickup, onSelectPickup }) {
  const [routes, setRoutes] = useState([]);
  const [buses, setBuses] = useState([]);
  const [waiting, setWaiting] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const { location, error: locationError, loading: locating, locate } = useUserLocation();
  const [selectedStops, setSelectedStops] = useState(() => selectedPickup ? { [selectedPickup.routeId]: selectedPickup.stop } : {});

  const refresh = async () => {
    setRefreshing(true);
    try {
      const [routeData, busData, waitingData] = await Promise.all([
        apiRequest('/api/routes', { token }),
        apiRequest('/api/buses', { token }),
        apiRequest('/api/waiting', { token }),
      ]);
      setRoutes(routeData);
      setBuses(busData);
      setWaiting(waitingData);
      setRefreshError('');
    } catch (error) {
      setRefreshError(getUserFriendlyMessage(error.message, 'Could not refresh data. Please try again.'));
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, []);

  const joinQueue = async (route) => {
    if (!location) {
      showMessage('Location needed', locationError || 'Press Locate me and allow location access before joining the pickup queue.');
      return;
    }
    if (Date.now() - location.timestamp > 5 * 60 * 1000) {
      showMessage('Location is stale', 'Update your location before joining the pickup queue.');
      return;
    }
    if (location.accuracy > 5000) {
      showMessage('Location is too approximate', 'Improve your device location accuracy and try again.');
      return;
    }
    const stop = selectedStops[route.id] || route.stops?.[0];
    try {
      await apiRequest('/api/waiting', { token, method: 'POST', body: { routeId: route.id, stop, lat: location.lat, lng: location.lng } });
      await refresh();
      showMessage('Pickup request sent', `Waiting at ${stop}`);
    } catch (error) {
      showMessage('Could not join', error.message);
    }
  };

  const cancelRequest = async (request) => {
    try {
      await apiRequest(`/api/waiting/${request.id}`, { token, method: 'PATCH', body: { status: 'Cancelled' } });
      await refresh();
    } catch (error) {
      showMessage('Could not cancel', error.message);
    }
  };

  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Text style={styles.sectionTitle}>Live routes</Text>
      {!!refreshError && <Text style={styles.errorText}>{refreshError}</Text>}
      <CurrentLocationCard location={location} error={locationError} loading={locating} onLocate={locate} />
      {waiting.filter((item) => item.status !== 'Cancelled' && item.status !== 'Completed').map((item) => (
        <View style={styles.card} key={item.id}>
          <Text style={styles.cardTitle}>Pickup: {item.stop}</Text>
          <Text style={styles.cardMeta}>{item.status}</Text>
          {item.status === 'Waiting' && <Pressable style={styles.dangerButton} onPress={() => cancelRequest(item)}><Text style={styles.dangerButtonText}>Cancel request</Text></Pressable>}
        </View>
      ))}
      {routes.map((route) => {
        const live = buses.filter((bus) => bus.routeId === route.id);
        const stop = selectedStops[route.id] || route.stops?.[0] || '';
        return (
          <View style={styles.card} key={route.id}>
            <Text style={styles.cardTitle}>{route.name}</Text>
            <Text style={styles.cardMeta}>{route.from} to {route.to} · {route.fare}</Text>
            <Text style={styles.cardMeta}>{live.length} live bus{live.length === 1 ? '' : 'es'}</Text>
            <Text style={styles.fieldLabel}>Pickup stop</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stopChoices}>
              {(route.stops || []).map((item) => (
              <Pressable key={item} style={[styles.chip, stop === item && styles.chipActive]} onPress={() => {
                setSelectedStops((current) => ({ ...current, [route.id]: item }));
                onSelectPickup?.({ routeId: route.id, routeName: route.name, stop: item });
              }}>
                  <Text style={[styles.chipText, stop === item && styles.chipTextActive]}>{item}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable style={styles.primarySmall} onPress={() => joinQueue(route)}><Text style={styles.primarySmallText}>Join pickup queue</Text></Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

function useRemoteList(path, token) {
  const [data, setData] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      setData(await apiRequest(path, { token }));
    } catch (error) {
      showMessage('Could not load data', error.message);
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => { refresh(); }, [path, token]);
  return { data, setData, refreshing, refresh };
}

function RoutesScreen({ token, driver = false, selectedPickup, onSelectPickup, onRequestPickup }) {
  const routes = useRemoteList('/api/routes', token);
  const buses = useRemoteList(driver ? '/api/me/bus' : '/api/buses', token);
  const myBus = driver ? buses.data?.bus : buses.data.find((item) => item.driverId);
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={routes.refreshing || buses.refreshing} onRefresh={() => { routes.refresh(); buses.refresh(); }} />}>
      <Text style={styles.sectionTitle}>{driver ? 'My route' : 'Nearby stops'}</Text>
      {!driver && <Text style={styles.cardMeta}>Choose a stop to use as your pickup point.</Text>}
      {driver && myBus && <View style={styles.card}><Text style={styles.cardTitle}>Assigned route</Text><Text style={styles.cardMeta}>{routes.data.find((route) => route.id === myBus.routeId)?.name || myBus.routeId}</Text></View>}
      {!driver && selectedPickup && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Pickup stop selected</Text>
          <Text style={styles.cardMeta}>{selectedPickup.routeName} · {selectedPickup.stop}</Text>
          <Pressable style={styles.primarySmall} onPress={onRequestPickup}>
            <Text style={styles.primarySmallText}>Continue to pickup request</Text>
          </Pressable>
        </View>
      )}
      {routes.data.map((route) => (
        <View style={styles.card} key={route.id}>
          <Text style={styles.cardTitle}>{route.name}</Text>
          <Text style={styles.cardMeta}>{route.from} to {route.to} · {route.distance} · {route.fare}</Text>
          {(route.stops || []).map((stop, index) => {
            const selected = !driver && selectedPickup?.routeId === route.id && selectedPickup.stop === stop;
            if (driver) return <Text style={styles.routeStop} key={stop}>{index + 1}.  {stop}</Text>;
            return (
              <Pressable
                key={stop}
                style={[styles.routeStopButton, selected && styles.routeStopButtonSelected]}
                onPress={() => onSelectPickup?.({ routeId: route.id, routeName: route.name, stop })}
                accessibilityRole="button"
                accessibilityLabel={`Select ${stop} on ${route.name} as your pickup stop`}
                accessibilityState={{ selected }}
              >
                <Text style={[styles.routeStop, selected && styles.routeStopSelected]}>{index + 1}.  {stop}</Text>
                <Text style={styles.routeStopAction}>{selected ? 'Selected' : 'Select'}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      {!routes.data.length && <Text style={styles.cardMeta}>No configured routes are available.</Text>}
    </ScrollView>
  );
}

function LiveBusesScreen({ token }) {
  const buses = useRemoteList('/api/buses', token);
  const { location, error, loading, locate } = useUserLocation();
  const live = buses.data.filter((bus) => {
    const updated = Date.parse(bus.locationUpdatedAt || '');
    return Number.isFinite(updated) && Date.now() - updated >= 0 && Date.now() - updated <= 120000 &&
      Number.isFinite(Number(bus.lat)) && Number.isFinite(Number(bus.lng));
  });
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={buses.refreshing} onRefresh={buses.refresh} />}>
      <Text style={styles.sectionTitle}>Live bus locations</Text>
      <CurrentLocationCard location={location} error={error} loading={loading} onLocate={locate} />
      {live.map((bus) => (
        <View style={styles.card} key={bus.id}>
          <Text style={styles.cardTitle}>{bus.plate}</Text>
          <Text style={styles.cardMeta}>{bus.driverName} · {bus.status} · {bus.capacity}</Text>
          <Text style={styles.cardMeta}>{Number(bus.lat).toFixed(5)}, {Number(bus.lng).toFixed(5)}</Text>
          <Pressable style={styles.secondaryButton} onPress={() => {
            const url = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(bus.lat)}&mlon=${encodeURIComponent(bus.lng)}#map=16/${encodeURIComponent(bus.lat)}/${encodeURIComponent(bus.lng)}`;
            if (Platform.OS === 'web') globalThis.open(url, '_blank', 'noopener,noreferrer');
            else import('react-native').then(({ Linking }) => Linking.openURL(url));
          }}><Text style={styles.secondaryButtonText}>Open location on map</Text></Pressable>
        </View>
      ))}
      {!live.length && <Text style={styles.cardMeta}>No buses have reported a recent location.</Text>}
    </ScrollView>
  );
}

function JourneysScreen({ token }) {
  const requests = useRemoteList('/api/waiting', token);
  const cancel = async (item) => {
    try {
      await apiRequest(`/api/waiting/${encodeURIComponent(item.id)}`, { token, method: 'PATCH', body: { status: 'Cancelled' } });
      await requests.refresh();
    } catch (error) {
      showMessage('Could not cancel request', error.message);
    }
  };
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={requests.refreshing} onRefresh={requests.refresh} />}>
      <Text style={styles.sectionTitle}>My pickup requests</Text>
      {requests.data.map((item) => (
        <View style={styles.card} key={item.id}>
          <Text style={styles.cardTitle}>{item.stop} · {item.status}</Text>
          <Text style={styles.cardMeta}>{item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}</Text>
          {item.status === 'Waiting' && <Pressable style={styles.dangerButton} onPress={() => cancel(item)}><Text style={styles.dangerButtonText}>Cancel request</Text></Pressable>}
        </View>
      ))}
      {!requests.data.length && <Text style={styles.cardMeta}>No pickup requests yet.</Text>}
    </ScrollView>
  );
}

function AnnouncementsScreen() {
  const announcements = useRemoteList('/api/announcements');
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={announcements.refreshing} onRefresh={announcements.refresh} />}>
      <Text style={styles.sectionTitle}>Announcements</Text>
      {announcements.data.map((item) => <View style={styles.card} key={item.id}><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.cardMeta}>{item.message}</Text></View>)}
      {!announcements.data.length && <Text style={styles.cardMeta}>No active announcements.</Text>}
    </ScrollView>
  );
}

function RatingsScreen({ token, role }) {
  const ratings = useRemoteList('/api/ratings', token);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');
  const submit = async () => {
    try {
      await apiRequest('/api/ratings', { token, method: 'POST', body: { score, comment: comment.trim() } });
      setComment('');
      await ratings.refresh();
      showMessage('Rating saved', 'Thank you for your feedback.');
    } catch (error) {
      showMessage('Could not submit rating', error.message);
    }
  };
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={ratings.refreshing} onRefresh={ratings.refresh} />}>
      <Text style={styles.sectionTitle}>Ratings</Text>
      {role === 'passenger' && <View style={styles.card}>
        <Text style={styles.cardTitle}>Rate your trip</Text>
        <View style={styles.segment}>{[5, 4, 3, 2, 1].map((value) => <Pressable key={value} style={[styles.segmentButton, score === value && styles.segmentActive]} onPress={() => setScore(value)}><Text style={[styles.segmentText, score === value && styles.segmentTextActive]}>{value} ★</Text></Pressable>)}</View>
        <TextInput style={[styles.input, styles.textArea]} value={comment} onChangeText={setComment} placeholder="Optional feedback" multiline maxLength={1000} />
        <Pressable style={styles.primarySmall} onPress={submit}><Text style={styles.primarySmallText}>Submit rating</Text></Pressable>
      </View>}
      {ratings.data.slice(0, 30).map((item) => <View style={styles.card} key={item.id}><Text style={styles.cardTitle}>{item.score}/5 ★</Text><Text style={styles.cardMeta}>{item.comment || 'No comment'}</Text></View>)}
      {!ratings.data.length && <Text style={styles.cardMeta}>No ratings yet.</Text>}
    </ScrollView>
  );
}

function DriverDashboard({ token }) {
  const [busData, setBusData] = useState(null);
  const [requests, setRequests] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [capacityInput, setCapacityInput] = useState('');
  const [locationSyncError, setLocationSyncError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const [assigned, waiting, routeList] = await Promise.all([
        apiRequest('/api/me/bus', { token }),
        apiRequest('/api/waiting', { token }),
        apiRequest('/api/routes', { token }),
      ]);
      setBusData(assigned.bus);
      setRequests(waiting);
      setRoutes(routeList);
      if (assigned.bus) setCapacityInput(String(assigned.bus.passengersOnboard || 0));
    } catch (error) {
      showMessage('Could not refresh', error.message);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => { refresh(); }, []);

  useEffect(() => {
    if (!busData?.accepting) {
      setLocationSyncError('');
      return undefined;
    }
    let active = true;
    let subscription;
    const watch = async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationSyncError('Location permission is required to share live bus updates.');
        return;
      }
      subscription = await Location.watchPositionAsync({
        accuracy: Location.Accuracy.High,
        timeInterval: 15000,
        distanceInterval: 30,
      }, ({ coords }) => {
        apiRequest('/api/me/bus', {
          token,
          method: 'PATCH',
          body: { lat: coords.latitude, lng: coords.longitude },
        }).then((updated) => {
          if (active) setBusData(updated);
        }).catch((error) => {
          if (active) setLocationSyncError(getUserFriendlyMessage(error.message));
        });
      });
    };
    watch().catch((error) => {
      if (active) setLocationSyncError(getUserFriendlyMessage(error.message));
    });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [busData?.accepting, token]);

  const updateBus = async (changes) => {
    try {
      const updated = await apiRequest('/api/me/bus', { token, method: 'PATCH', body: changes });
      setBusData(updated);
    } catch (error) {
      showMessage('Bus update failed', error.message);
    }
  };

  const shareLocation = async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        showMessage('Location required', 'Allow location access to share the bus position.');
        return;
      }
      const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await updateBus({ lat: fix.coords.latitude, lng: fix.coords.longitude });
    } catch (error) {
      showMessage('Could not get location', error.message);
    }
  };

  const updateCapacity = async () => {
    const count = Number(capacityInput);
    if (!Number.isInteger(count) || count < 0 || count > Number(busData?.capacityTotal)) {
      showMessage('Invalid passenger count', `Enter a whole number between 0 and ${busData?.capacityTotal || 0}.`);
      return;
    }
    await updateBus({ passengersOnboard: count });
  };

  const moveRequest = async (request, status) => {
    try {
      await apiRequest(`/api/waiting/${request.id}`, { token, method: 'PATCH', body: { status } });
      await refresh();
    } catch (error) {
      showMessage('Could not update pickup', error.message);
    }
  };

  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Text style={styles.sectionTitle}>Driver workspace</Text>
      {!busData ? (
        <View style={styles.card}><Text style={styles.cardTitle}>No bus assigned</Text><Text style={styles.cardMeta}>Ask an administrator to verify you and assign a vehicle.</Text></View>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{busData.plate}</Text>
            <Text style={styles.cardMeta}>{busData.status} · {busData.capacity}</Text>
            {!!locationSyncError && <Text style={styles.errorText}>{locationSyncError}</Text>}
            {busData.locationUpdatedAt && <LocationMap latitude={busData.lat} longitude={busData.lng} height={220} />}
            <Text style={styles.fieldLabel}>Passengers onboard (max {busData.capacityTotal})</Text>
            <TextInput style={styles.input} value={capacityInput} onChangeText={setCapacityInput} keyboardType="number-pad" />
            <Pressable style={styles.secondaryButton} onPress={updateCapacity}><Text style={styles.secondaryButtonText}>Update passenger count</Text></Pressable>
            <Pressable style={styles.secondaryButton} onPress={shareLocation}><Text style={styles.secondaryButtonText}>Share current location</Text></Pressable>
            <Pressable style={[styles.primarySmall, { marginTop: 8 }]} onPress={() => updateBus({ accepting: !busData.accepting })}><Text style={styles.primarySmallText}>{busData.accepting ? 'Stop accepting pickups' : 'Start accepting pickups'}</Text></Pressable>
            <Text style={styles.fieldLabel}>Change route</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stopChoices}>
              {routes.map((route) => <Pressable key={route.id} style={[styles.chip, busData.routeId === route.id && styles.chipActive]} onPress={() => updateBus({ routeId: route.id })}><Text style={[styles.chipText, busData.routeId === route.id && styles.chipTextActive]}>{route.name}</Text></Pressable>)}
            </ScrollView>
            <Text style={styles.fieldLabel}>Current stop</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stopChoices}>
              {(routes.find((route) => route.id === busData.routeId)?.stops || []).map((stop) => <Pressable key={stop} style={[styles.chip, busData.currentStop === stop && styles.chipActive]} onPress={() => updateBus({ currentStop: stop })}><Text style={[styles.chipText, busData.currentStop === stop && styles.chipTextActive]}>{stop}</Text></Pressable>)}
            </ScrollView>
          </View>
          <Text style={styles.subheading}>Pickup requests</Text>
          {requests.map((request) => (
            <View style={styles.card} key={request.id}>
              <Text style={styles.cardTitle}>{request.passengerName}</Text>
              <Text style={styles.cardMeta}>{request.stop} · {request.status}</Text>
              {request.status === 'Waiting' && <Pressable style={styles.primarySmall} onPress={() => moveRequest(request, 'Accepted')}><Text style={styles.primarySmallText}>Accept</Text></Pressable>}
              {request.status === 'Accepted' && <Pressable style={styles.primarySmall} onPress={() => moveRequest(request, 'Picked up')}><Text style={styles.primarySmallText}>Mark picked up</Text></Pressable>}
              {request.status === 'Picked up' && <Pressable style={styles.primarySmall} onPress={() => moveRequest(request, 'Completed')}><Text style={styles.primarySmallText}>Complete trip</Text></Pressable>}
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function AdminDashboard({ token }) {
  const [analytics, setAnalytics] = useState(null);
  const [users, setUsers] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const [analyticsData, userData] = await Promise.all([
        apiRequest('/api/analytics', { token }),
        apiRequest('/api/users', { token }),
      ]);
      setAnalytics(analyticsData);
      setUsers(userData);
    } catch (error) {
      showMessage('Could not refresh', error.message);
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => { refresh(); }, []);

  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Text style={styles.sectionTitle}>Administration</Text>
      {analytics && (
        <View style={styles.metricGrid}>
          <Metric label="Passengers" value={analytics.totalPassengers} />
          <Metric label="Drivers" value={analytics.totalDrivers} />
          <Metric label="Live buses" value={analytics.liveBuses} />
          <Metric label="Open reports" value={analytics.openReports} />
        </View>
      )}
      <Text style={styles.subheading}>Users</Text>
      {users.slice(0, 30).map((item) => (
        <View style={styles.card} key={item.id}>
          <Text style={styles.cardTitle}>{item.name}</Text>
          <Text style={styles.cardMeta}>{item.role} · {item.status}{item.role === 'driver' ? ` · ${item.verified ? 'Verified' : 'Verification pending'}` : ''}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function VerificationScreen({ token }) {
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState({ legalName: '', nationalId: '', licenseNumber: '', licenseExpiry: '', vehiclePlate: '', vehicleMakeModel: '' });
  const [saving, setSaving] = useState(false);
  const refresh = async () => {
    try {
      const result = await apiRequest('/api/me/verification', { token });
      setStatus(result);
      if (result.details) setForm((current) => ({ ...current, ...result.details }));
    } catch (error) {
      showMessage('Could not load verification', error.message);
    }
  };
  useEffect(() => { refresh(); }, []);
  const submit = async () => {
    setSaving(true);
    try {
      const result = await apiRequest('/api/me/verification', { token, method: 'POST', body: form });
      setStatus(result);
      showMessage('Verification submitted', 'An administrator will review your identity and vehicle details.');
    } catch (error) {
      showMessage('Could not submit verification', error.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <ScrollView style={styles.content}>
      <Text style={styles.sectionTitle}>Driver verification</Text>
      <View style={styles.card}>
        <Text style={styles.cardMeta}>Status: {status?.status || 'Loading'}{status?.reviewNote ? `\n${status.reviewNote}` : ''}</Text>
        {[
          ['legalName', 'Legal name'],
          ['nationalId', 'NRC / national ID'],
          ['licenseNumber', 'Driver license number'],
          ['licenseExpiry', 'License expiry (YYYY-MM-DD)'],
          ['vehiclePlate', 'Vehicle registration'],
          ['vehicleMakeModel', 'Vehicle make and model'],
        ].map(([key, label]) => <TextInput key={key} style={styles.input} value={form[key]} onChangeText={(value) => setForm((current) => ({ ...current, [key]: value }))} placeholder={label} autoCapitalize={key === 'vehiclePlate' ? 'characters' : 'words'} />)}
        <Pressable style={styles.primarySmall} disabled={saving} onPress={submit}><Text style={styles.primarySmallText}>{saving ? 'Submitting…' : 'Submit for review'}</Text></Pressable>
      </View>
    </ScrollView>
  );
}

function DriverSubscriptionScreen({ token }) {
  const subscriptions = useRemoteList('/api/subscriptions', token);
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={subscriptions.refreshing} onRefresh={subscriptions.refresh} />}>
      <Text style={styles.sectionTitle}>Subscription</Text>
      <View style={styles.card}><Text style={styles.cardTitle}>Payment checkout unavailable</Text><Text style={styles.cardMeta}>Airtel Money payment is not enabled. No payment is simulated; contact an administrator about subscription access.</Text></View>
      {subscriptions.data.map((item) => <View style={styles.card} key={item.id}><Text style={styles.cardTitle}>{item.packageName || 'Subscription'}</Text><Text style={styles.cardMeta}>{item.status} · {item.startDate} – {item.endDate} · Payment: {item.paymentStatus || 'Not recorded'}</Text></View>)}
      {!subscriptions.data.length && <Text style={styles.cardMeta}>No subscriptions are recorded.</Text>}
    </ScrollView>
  );
}

function AdminUsersScreen({ token, driversOnly }) {
  const users = useRemoteList('/api/users', token);
  const records = users.data.filter((person) => !driversOnly || person.role === 'driver');
  const updateUser = async (person, changes, message) => {
    try {
      const path = changes.verified !== undefined
        ? `/api/users/${encodeURIComponent(person.id)}/verification`
        : `/api/users/${encodeURIComponent(person.id)}/status`;
      const updated = await apiRequest(path, { token, method: 'PATCH', body: changes });
      users.setData((current) => current.map((item) => item.id === updated.id ? updated : item));
      showMessage(message);
    } catch (error) {
      showMessage('Could not update account', error.message);
    }
  };
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={users.refreshing} onRefresh={users.refresh} />}>
      <Text style={styles.sectionTitle}>{driversOnly ? 'Drivers' : 'Users'}</Text>
      {records.map((person) => (
        <View style={styles.card} key={person.id}>
          <Text style={styles.cardTitle}>{person.name} · {person.role}</Text>
          <Text style={styles.cardMeta}>{person.email} · {person.phone || 'No phone'} · {person.status}</Text>
          {person.role === 'driver' && (
            <>
              <Text style={styles.cardMeta}>{person.verified ? 'Verified' : person.verificationStatus || 'Not verified'}</Text>
              {person.verification && <Text style={styles.cardMeta}>{person.verification.legalName} · {person.verification.nationalId} · {person.verification.licenseNumber} · {person.verification.vehiclePlate} · {person.verification.vehicleMakeModel}</Text>}
              {!!person.verificationReviewNote && <Text style={styles.cardMeta}>Review: {person.verificationReviewNote}</Text>}
              {person.verification && <View style={styles.actionRow}>
                <Pressable style={styles.primarySmall} onPress={() => updateUser(person, { verified: !person.verified }, person.verified ? 'Driver verification revoked' : 'Driver verified')}><Text style={styles.primarySmallText}>{person.verified ? 'Revoke verification' : 'Approve driver'}</Text></Pressable>
                {!person.verified && <Pressable style={styles.secondaryButton} onPress={() => updateUser(person, { verified: false, reviewNote: 'Please correct your identity or vehicle details and resubmit.' }, 'Requested updated verification details')}><Text style={styles.secondaryButtonText}>Request changes</Text></Pressable>}
              </View>}
            </>
          )}
          <Pressable style={person.status === 'Active' ? styles.dangerButton : styles.secondaryButton} onPress={() => updateUser(person, { status: person.status === 'Active' ? 'Suspended' : 'Active' }, `Account ${person.status === 'Active' ? 'suspended' : 'activated'}`)}>
            <Text style={person.status === 'Active' ? styles.dangerButtonText : styles.secondaryButtonText}>{person.status === 'Active' ? 'Suspend account' : 'Activate account'}</Text>
          </Pressable>
        </View>
      ))}
      {!records.length && <Text style={styles.cardMeta}>No accounts found.</Text>}
    </ScrollView>
  );
}

function AdminRoutesScreen({ token }) {
  const routes = useRemoteList('/api/routes', token);
  const users = useRemoteList('/api/users', token);
  const buses = useRemoteList('/api/buses', token);
  const [routeId, setRouteId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [plate, setPlate] = useState('');
  const [seats, setSeats] = useState('14');
  const drivers = users.data.filter((person) => person.role === 'driver' && person.status === 'Active' && person.verified && !buses.data.some((bus) => bus.driverId === person.id));
  const assign = async () => {
    try {
      const bus = await apiRequest('/api/buses', { token, method: 'POST', body: { routeId: routeId || routes.data[0]?.id, driverId, plate: plate.trim(), seats: Number(seats) } });
      setPlate('');
      await buses.refresh();
      showMessage('Vehicle assigned', `${bus.plate} is assigned to ${bus.driverName}.`);
    } catch (error) {
      showMessage('Could not assign vehicle', error.message);
    }
  };
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={routes.refreshing || users.refreshing || buses.refreshing} onRefresh={() => { routes.refresh(); users.refresh(); buses.refresh(); }} />}>
      <Text style={styles.sectionTitle}>Routes and vehicles</Text>
      {routes.data.map((route) => <View style={styles.card} key={route.id}><Text style={styles.cardTitle}>{route.name}</Text><Text style={styles.cardMeta}>{route.from} to {route.to} · {route.fare}</Text><Text style={styles.cardMeta}>{route.stops.join(' → ')}</Text></View>)}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Assign vehicle</Text>
        <Text style={styles.fieldLabel}>Route</Text>
        <View style={styles.choiceList}>{routes.data.map((route) => <Pressable key={route.id} style={[styles.chip, (routeId || routes.data[0]?.id) === route.id && styles.chipActive]} onPress={() => setRouteId(route.id)}><Text style={[styles.chipText, (routeId || routes.data[0]?.id) === route.id && styles.chipTextActive]}>{route.name}</Text></Pressable>)}</View>
        <Text style={styles.fieldLabel}>Verified driver</Text>
        <View style={styles.choiceList}>{drivers.map((person) => <Pressable key={person.id} style={[styles.chip, driverId === person.id && styles.chipActive]} onPress={() => setDriverId(person.id)}><Text style={[styles.chipText, driverId === person.id && styles.chipTextActive]}>{person.name}</Text></Pressable>)}</View>
        {!drivers.length && <Text style={styles.cardMeta}>No available verified drivers. Verify a driver first.</Text>}
        <TextInput style={styles.input} value={plate} onChangeText={setPlate} placeholder="Vehicle registration" autoCapitalize="characters" />
        <TextInput style={styles.input} value={seats} onChangeText={setSeats} placeholder="Seat capacity" keyboardType="number-pad" />
        <Pressable disabled={!driverId || !plate.trim()} style={styles.primarySmall} onPress={assign}><Text style={styles.primarySmallText}>Assign vehicle</Text></Pressable>
      </View>
      <Text style={styles.subheading}>Assigned vehicles</Text>
      {buses.data.map((bus) => <View style={styles.card} key={bus.id}><Text style={styles.cardTitle}>{bus.plate}</Text><Text style={styles.cardMeta}>{bus.driverName} · {routes.data.find((item) => item.id === bus.routeId)?.name || bus.routeId} · {bus.capacity}</Text></View>)}
    </ScrollView>
  );
}

function AdminSubscriptionsScreen({ token }) {
  const subscriptions = useRemoteList('/api/subscriptions', token);
  const packages = useRemoteList('/api/packages', token);
  const users = useRemoteList('/api/users', token);
  const [driverId, setDriverId] = useState('');
  const [packageId, setPackageId] = useState('');
  const [name, setName] = useState('');
  const [days, setDays] = useState('30');
  const [price, setPrice] = useState('');
  const drivers = users.data.filter((person) => person.role === 'driver' && person.verified && person.status === 'Active');
  const createPackage = async () => {
    try {
      const item = await apiRequest('/api/packages', { token, method: 'POST', body: { name: name.trim(), periodDays: Number(days), price: Number(price) } });
      packages.setData((current) => [...current, item]);
      setName('');
      setPrice('');
      showMessage('Package created');
    } catch (error) {
      showMessage('Could not create package', error.message);
    }
  };
  const assignSubscription = async () => {
    try {
      await apiRequest('/api/subscriptions', { token, method: 'POST', body: { driverId, packageId } });
      await subscriptions.refresh();
      showMessage('Subscription assigned', 'This administrator-granted subscription does not record payment.');
    } catch (error) {
      showMessage('Could not assign subscription', error.message);
    }
  };
  const setStatus = async (item, status) => {
    try {
      const updated = await apiRequest(`/api/subscriptions/${encodeURIComponent(item.id)}`, { token, method: 'PATCH', body: { status } });
      subscriptions.setData((current) => current.map((record) => record.id === updated.id ? updated : record));
    } catch (error) {
      showMessage('Could not update subscription', error.message);
    }
  };
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={subscriptions.refreshing || packages.refreshing || users.refreshing} onRefresh={() => { subscriptions.refresh(); packages.refresh(); users.refresh(); }} />}>
      <Text style={styles.sectionTitle}>Subscriptions</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Create package</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Package name" />
        <TextInput style={styles.input} value={days} onChangeText={setDays} placeholder="Duration in days" keyboardType="number-pad" />
        <TextInput style={styles.input} value={price} onChangeText={setPrice} placeholder="Price (K)" keyboardType="decimal-pad" />
        <Pressable style={styles.primarySmall} onPress={createPackage}><Text style={styles.primarySmallText}>Create package</Text></Pressable>
      </View>
      {packages.data.map((item) => <View style={styles.card} key={item.id}><Text style={styles.cardTitle}>{item.name} · K{item.price} · {item.periodDays} days</Text><Text style={styles.cardMeta}>{item.active ? 'Active' : 'Inactive'}</Text><Pressable style={styles.secondaryButton} onPress={async () => {
        try {
          const updated = await apiRequest(`/api/packages/${encodeURIComponent(item.id)}`, { token, method: 'PATCH', body: { active: !item.active } });
          packages.setData((current) => current.map((pkg) => pkg.id === updated.id ? updated : pkg));
        } catch (error) { showMessage('Could not update package', error.message); }
      }}><Text style={styles.secondaryButtonText}>{item.active ? 'Deactivate package' : 'Activate package'}</Text></Pressable></View>)}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Assign subscription</Text>
        <View style={styles.choiceList}>{drivers.map((person) => <Pressable key={person.id} style={[styles.chip, driverId === person.id && styles.chipActive]} onPress={() => setDriverId(person.id)}><Text style={[styles.chipText, driverId === person.id && styles.chipTextActive]}>{person.name}</Text></Pressable>)}</View>
        <View style={styles.choiceList}>{packages.data.filter((pkg) => pkg.active).map((pkg) => <Pressable key={pkg.id} style={[styles.chip, packageId === pkg.id && styles.chipActive]} onPress={() => setPackageId(pkg.id)}><Text style={[styles.chipText, packageId === pkg.id && styles.chipTextActive]}>{pkg.name}</Text></Pressable>)}</View>
        <Pressable style={styles.primarySmall} disabled={!driverId || !packageId} onPress={assignSubscription}><Text style={styles.primarySmallText}>Assign today</Text></Pressable>
      </View>
      {subscriptions.data.map((item) => <View style={styles.card} key={item.id}><Text style={styles.cardTitle}>{item.packageName} · {item.driverName}</Text><Text style={styles.cardMeta}>{item.status} · K{item.amount} · {item.startDate} – {item.endDate}</Text><View style={styles.choiceList}>{['Active', 'Expired', 'Cancelled'].filter((status) => status !== item.status).map((status) => <Pressable key={status} style={styles.chip} onPress={() => setStatus(item, status)}><Text style={styles.chipText}>Set {status}</Text></Pressable>)}</View></View>)}
    </ScrollView>
  );
}

function AdminPaymentsScreen({ token }) {
  const payments = useRemoteList('/api/payments', token);
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={payments.refreshing} onRefresh={payments.refresh} />}>
      <Text style={styles.sectionTitle}>Payment records</Text>
      <View style={styles.card}><Text style={styles.cardMeta}>Read-only provider records. Airtel Money checkout is not enabled; no payment is simulated.</Text></View>
      {payments.data.map((item) => <View style={styles.card} key={item.id}><Text style={styles.cardTitle}>K{item.amount} · {item.status}</Text><Text style={styles.cardMeta}>{item.method || item.provider || 'Provider not specified'} · {item.date || item.createdAt || 'Date unavailable'}</Text></View>)}
      {!payments.data.length && <Text style={styles.cardMeta}>No payment records.</Text>}
    </ScrollView>
  );
}

function AdminReportsScreen({ token }) {
  const reports = useRemoteList('/api/reports', token);
  const updateStatus = async (item, status) => {
    try {
      const updated = await apiRequest(`/api/reports/${encodeURIComponent(item.id)}`, { token, method: 'PATCH', body: { status } });
      reports.setData((current) => current.map((record) => record.id === updated.id ? updated : record));
    } catch (error) {
      showMessage('Could not update report', error.message);
    }
  };
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={reports.refreshing} onRefresh={reports.refresh} />}>
      <Text style={styles.sectionTitle}>Safety reports</Text>
      {reports.data.map((item) => <View style={styles.card} key={item.id}>
        <Text style={styles.cardTitle}>{item.reporterName || 'User'} · {item.status}</Text>
        <Text style={styles.cardMeta}>{item.description}</Text>
        <View style={styles.choiceList}>{['Open', 'Reviewed', 'Closed'].filter((status) => status !== item.status).map((status) => <Pressable key={status} style={styles.chip} onPress={() => updateStatus(item, status)}><Text style={styles.chipText}>Set {status}</Text></Pressable>)}</View>
      </View>)}
      {!reports.data.length && <Text style={styles.cardMeta}>No safety reports.</Text>}
    </ScrollView>
  );
}

function AdminAnnouncementsScreen({ token }) {
  const announcements = useRemoteList('/api/admin/announcements', token);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const create = async () => {
    try {
      const item = await apiRequest('/api/announcements', { token, method: 'POST', body: { title: title.trim(), message: message.trim() } });
      announcements.setData((current) => [item, ...current]);
      setTitle('');
      setMessage('');
      showMessage('Announcement published');
    } catch (error) {
      showMessage('Could not publish announcement', error.message);
    }
  };
  const toggle = async (item) => {
    try {
      const updated = await apiRequest(`/api/announcements/${encodeURIComponent(item.id)}`, { token, method: 'PATCH', body: { active: !item.active } });
      announcements.setData((current) => current.map((record) => record.id === updated.id ? updated : record));
    } catch (error) {
      showMessage('Could not update announcement', error.message);
    }
  };
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={announcements.refreshing} onRefresh={announcements.refresh} />}>
      <Text style={styles.sectionTitle}>Announcements</Text>
      <View style={styles.card}>
        <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Title" maxLength={120} />
        <TextInput style={[styles.input, styles.textArea]} value={message} onChangeText={setMessage} placeholder="Message" multiline maxLength={2000} />
        <Pressable disabled={!title.trim() || !message.trim()} style={styles.primarySmall} onPress={create}><Text style={styles.primarySmallText}>Publish</Text></Pressable>
      </View>
      {announcements.data.map((item) => <View style={styles.card} key={item.id}><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.cardMeta}>{item.message}</Text><Pressable style={styles.secondaryButton} onPress={() => toggle(item)}><Text style={styles.secondaryButtonText}>{item.active ? 'Deactivate' : 'Reactivate'}</Text></Pressable></View>)}
    </ScrollView>
  );
}

function Metric({ label, value }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

function ProfileScreen({ token, user, onUpdated }) {
  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const save = async () => {
    try {
      const response = await apiRequest('/api/me', { token, method: 'PATCH', body: { name: name.trim(), phone: phone.trim() } });
      onUpdated(response.user);
      showMessage('Profile saved');
    } catch (error) {
      showMessage('Could not save', error.message);
    }
  };
  return (
    <ScrollView style={styles.content}>
      <Text style={styles.sectionTitle}>Profile</Text>
      <View style={styles.card}>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Full name" />
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Phone number" keyboardType="phone-pad" />
        <Pressable style={styles.primarySmall} onPress={save}><Text style={styles.primarySmallText}>Save profile</Text></Pressable>
      </View>
    </ScrollView>
  );
}

function SettingsScreen({ token, user, onUpdated }) {
  const keys = [
    ['shareLiveLocation', 'Share live location while using pickup'],
    ['tripNotifications', 'Receive trip notifications'],
    ['emergencyNotifications', 'Emergency notifications to contacts'],
    ['routeRecommendations', 'Personalize route recommendations'],
  ];
  const [preferences, setPreferences] = useState(user.preferences || {});
  const toggle = async (key) => {
    const next = { ...preferences, [key]: preferences[key] !== true };
    try {
      const result = await apiRequest('/api/me', { token, method: 'PATCH', body: { preferences: { [key]: next[key] } } });
      setPreferences(next);
      onUpdated(result.user);
    } catch (error) {
      showMessage('Could not save setting', error.message);
    }
  };
  return (
    <ScrollView style={styles.content}>
      <Text style={styles.sectionTitle}>Privacy & settings</Text>
      {keys.map(([key, label]) => <View style={styles.card} key={key}>
        <Text style={styles.cardTitle}>{label}</Text>
        <Pressable style={preferences[key] ? styles.primarySmall : styles.secondaryButton} onPress={() => toggle(key)}><Text style={preferences[key] ? styles.primarySmallText : styles.secondaryButtonText}>{preferences[key] ? 'On · Turn off' : 'Off · Turn on'}</Text></Pressable>
      </View>)}
    </ScrollView>
  );
}

function SupportScreen({ token, user }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (message.trim().length < 5) {
      showMessage('Describe the issue', 'Enter at least 5 characters.');
      return;
    }
    try {
      setSending(true);
      await apiRequest('/api/reports', { token, method: 'POST', body: { description: message.trim() } });
      setMessage('');
      showMessage('Report sent', 'Your report was saved for administrator review.');
    } catch (error) {
      showMessage('Could not send', error.message);
    } finally {
      setSending(false);
    }
  };
  const sendSos = async () => {
    try {
      let coords;
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status === 'granted') {
        const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        coords = { lat: fix.coords.latitude, lng: fix.coords.longitude };
      }
      await apiRequest('/api/sos', { token, method: 'POST', body: coords || {} });
      showMessage('SOS recorded', 'This alert is recorded for Pick Up X administrators. It does not contact emergency services.');
    } catch (error) {
      showMessage('Could not send SOS', error.message);
    }
  };
  const alerts = useRemoteList(user?.role === 'admin' ? '/api/sos' : '/api/announcements', token);
  return (
    <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={alerts.refreshing} onRefresh={alerts.refresh} />}>
      <Text style={styles.sectionTitle}>{user?.role === 'admin' ? 'SOS alerts & support' : 'Support & SOS'}</Text>
      {user?.role === 'admin' ? alerts.data.map((item) => <View style={styles.card} key={item.id}>
        <Text style={styles.cardTitle}>{item.name} · {item.status}</Text>
        <Text style={styles.cardMeta}>{item.description || 'No description'}{item.lat ? ` · ${item.lat}, ${item.lng}` : ''}</Text>
        <View style={styles.choiceList}>{(item.status === 'Open' ? ['Acknowledged'] : item.status === 'Acknowledged' ? ['Resolved'] : ['Open']).map((status) => <Pressable key={status} style={styles.chip} onPress={async () => {
          try {
            const updated = await apiRequest(`/api/sos/${encodeURIComponent(item.id)}`, { token, method: 'PATCH', body: { status } });
            alerts.setData((current) => current.map((record) => record.id === updated.id ? updated : record));
          } catch (error) { showMessage('Could not update alert', error.message); }
        }}><Text style={styles.chipText}>{status}</Text></Pressable>)}</View>
      </View>) : <>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Emergency SOS</Text>
        <Text style={styles.cardMeta}>Sends an alert to Pick Up X administrators. It does not call emergency services.</Text>
        <Pressable style={styles.dangerButton} onPress={sendSos}><Text style={styles.dangerButtonText}>Send SOS alert</Text></Pressable>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Safety report</Text>
        <TextInput style={[styles.input, styles.textArea]} value={message} onChangeText={setMessage} placeholder="Describe misconduct or suspicious activity" multiline />
        <Pressable style={styles.dangerButton} disabled={sending} onPress={send}><Text style={styles.dangerButtonText}>{sending ? 'Sending…' : 'Send report'}</Text></Pressable>
      </View>
      </>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  appRoot: { flex: 1 },
  safe: { flex: 1, backgroundColor: '#f3f6ef' },
  authBackground: { flex: 1 },
  authBackgroundImage: { width: '100%', height: '100%' },
  authScrim: { flex: 1, backgroundColor: 'rgba(8,15,10,0.48)' },
  authSafe: { justifyContent: 'center', padding: 20, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f3f6ef' },
  brand: { alignItems: 'center', marginBottom: 24 },
  logoMark: { width: 52, height: 52, borderRadius: 14, backgroundColor: '#1d2d20', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  logoDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#78c948' },
  brandText: { fontSize: 20, fontWeight: '800', color: '#1d2d20' },
  authBrandText: { color: '#fff', textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 },
  authCard: { width: '100%', maxWidth: 460, alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.97)', borderRadius: 18, padding: 18 },
  photoCreditsButton: { alignSelf: 'center', marginTop: 14, padding: 6 },
  photoCreditsText: { color: 'rgba(255,255,255,0.9)', fontSize: 10, textDecorationLine: 'underline', textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  authTitle: { fontSize: 24, fontWeight: '800', color: '#1d2d20', marginBottom: 16 },
  input: { borderWidth: 1, borderColor: '#dfe6d9', backgroundColor: '#fafcf8', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 10, color: '#1d2d20' },
  textArea: { minHeight: 110, textAlignVertical: 'top' },
  segment: { flexDirection: 'row', backgroundColor: '#edf2e8', borderRadius: 10, padding: 3, marginBottom: 10 },
  segmentButton: { flex: 1, alignItems: 'center', borderRadius: 8, paddingVertical: 9 },
  segmentActive: { backgroundColor: '#77b82a' },
  segmentText: { color: '#5d6957', fontWeight: '700' },
  segmentTextActive: { color: '#fff' },
  primaryButton: { backgroundColor: '#77b82a', borderRadius: 10, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  linkButton: { alignItems: 'center', marginTop: 16 },
  linkText: { color: '#5a704e', fontWeight: '600' },
  appLayout: { flex: 1, flexDirection: 'row' },
  mainPanel: { flex: 1, minWidth: 0 },
  header: { minHeight: 68, paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e6ebdf' },
  menuButton: { width: 42, height: 42, borderRadius: 10, backgroundColor: '#edf3e7', alignItems: 'center', justifyContent: 'center', gap: 4 },
  menuLine: { width: 19, height: 2, borderRadius: 1, backgroundColor: '#35502b' },
  headerEyebrow: { fontSize: 11, color: '#7b8974', fontWeight: '800', letterSpacing: 1 },
  headerTitle: { fontSize: 21, color: '#1d2d20', fontWeight: '800' },
  signOut: { paddingHorizontal: 10, paddingVertical: 8 },
  signOutText: { color: '#6b7e61', fontWeight: '700' },
  content: { flex: 1, padding: 16 },
  sectionTitle: { fontSize: 23, fontWeight: '800', color: '#1d2d20', marginBottom: 12 },
  subheading: { fontSize: 16, fontWeight: '800', color: '#1d2d20', marginTop: 12, marginBottom: 8 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#e7ecdf' },
  cardTitle: { fontSize: 17, fontWeight: '800', color: '#1d2d20', marginBottom: 4 },
  cardMeta: { color: '#71806a', marginBottom: 8 },
  errorText: { color: '#9e453d', fontWeight: '700', marginBottom: 8 },
  primarySmall: { backgroundColor: '#77b82a', borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingVertical: 11 },
  primarySmallText: { color: '#fff', fontWeight: '800' },
  secondaryButton: { backgroundColor: '#edf3e7', borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, marginBottom: 10 },
  secondaryButtonText: { color: '#4e663f', fontWeight: '800' },
  dangerButton: { backgroundColor: '#9e453d', borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingVertical: 11 },
  dangerButtonText: { color: '#fff', fontWeight: '800' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { width: '48%', backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#e7ecdf' },
  metricValue: { fontSize: 24, fontWeight: '800', color: '#77b82a' },
  metricLabel: { color: '#71806a', marginTop: 3 },
  sidebar: { width: 248, backgroundColor: '#1d2d20', paddingHorizontal: 14, paddingVertical: 16 },
  sidebarBrand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: '#39493b' },
  sidebarBrandTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  sidebarRole: { color: '#b6c4ac', fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 3 },
  sidebarNavigation: { flex: 1, marginTop: 14 },
  sidebarItem: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 4 },
  sidebarItemActive: { backgroundColor: '#78c948' },
  sidebarItemText: { color: '#d9e2d4', fontSize: 14, fontWeight: '700' },
  sidebarItemTextActive: { color: '#1d2d20' },
  sidebarSignOut: { borderTopWidth: 1, borderTopColor: '#39493b', paddingTop: 16, paddingHorizontal: 12, paddingBottom: 8 },
  sidebarSignOutText: { color: '#fff', fontWeight: '800' },
  drawerOverlay: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.42)' },
  drawerScrim: { ...StyleSheet.absoluteFillObject },
  notificationOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(12,21,15,0.62)' },
  notificationCard: { width: '100%', maxWidth: 420, borderRadius: 22, padding: 24, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede4', shadowColor: '#0d190d', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.2, shadowRadius: 28, elevation: 12 },
  notificationHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  notificationIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#edf3e7' },
  notificationIconError: { backgroundColor: '#fff0ed' },
  notificationIconSuccess: { backgroundColor: '#e9f6e5' },
  notificationIconText: { color: '#49623c', fontSize: 20, fontWeight: '900' },
  notificationEyebrow: { color: '#71806a', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  notificationTitle: { color: '#1d2d20', fontSize: 21, lineHeight: 27, fontWeight: '800', marginBottom: 8 },
  notificationMessage: { color: '#5e6b59', fontSize: 14, lineHeight: 21, marginBottom: 22 },
  notificationButton: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1d2d20', paddingHorizontal: 18 },
  notificationButtonText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  fieldLabel: { color: '#5d6957', fontSize: 13, fontWeight: '800', marginBottom: 6, marginTop: 6 },
  stopChoices: { marginBottom: 10 },
  choiceList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { backgroundColor: '#edf2e8', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, marginRight: 6, marginBottom: 6 },
  chipActive: { backgroundColor: '#77b82a' },
  chipText: { color: '#4e663f', fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: '#fff' },
  routeStop: { color: '#53634c', paddingVertical: 4 },
  routeStopButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 9, paddingHorizontal: 10, marginBottom: 4, backgroundColor: '#f8faf6' },
  routeStopButtonSelected: { backgroundColor: '#edf3e7' },
  routeStopSelected: { color: '#1d2d20', fontWeight: '800' },
  routeStopAction: { color: '#5a704e', fontSize: 11, fontWeight: '800', marginLeft: 8 },
  actionRow: { gap: 8, marginBottom: 10 },
  mapHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  mapHeadingText: { flex: 1 },
  mapLocateButton: { backgroundColor: '#edf3e7', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  mapLocateText: { color: '#4e663f', fontWeight: '800' },
  mapCoordinates: { color: '#71806a', fontSize: 12, marginTop: 8 },
});
