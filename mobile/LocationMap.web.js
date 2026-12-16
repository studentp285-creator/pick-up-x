import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

const isValidCoordinate = (value, min, max) => Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;

export default function LocationMap({ latitude, longitude, height = 280 }) {
  if (!isValidCoordinate(latitude, -90, 90) || !isValidCoordinate(longitude, -180, 180)) {
    return <View style={[styles.container, { height }]}><Text style={styles.message}>Allow location access to center the map on you.</Text></View>;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  const params = new URLSearchParams({
    bbox: `${lng - 0.02},${lat - 0.02},${lng + 0.02},${lat + 0.02}`,
    layer: 'mapnik',
    marker: `${lat},${lng}`,
  });
  return (
    <View style={[styles.container, { height }]}>
      <iframe
        title="Map centered on your current location"
        src={`https://www.openstreetmap.org/export/embed.html?${params.toString()}`}
        style={styles.frame}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', overflow: 'hidden', borderRadius: 12, backgroundColor: '#e8eee1' },
  frame: { width: '100%', height: '100%', border: 0 },
  message: { padding: 18, color: '#596653', textAlign: 'center' },
});
