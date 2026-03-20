/**
 * LiveMapModal
 *
 * Full-screen map showing both users' live positions.
 * Your position: pastel blue dot with pulse animation.
 * Match's position: pastel coral dot with their profile thumbnail.
 *
 * For MVP: raw GPS positions are shown (no trail snapping overlay yet).
 * Position labels use the snappedTo text from the hook.
 */

import { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Animated,
  Easing,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import MapView, { Marker, Circle, PROVIDER_DEFAULT } from 'react-native-maps';
import type { LivePosition } from '@/src/hooks/useLiveLocation';

// ─── Crystal Mountain map center ──────────────────────────────────────────────

const CRYSTAL_CENTER = {
  latitude:        46.9280,
  longitude:       -121.4997,
  latitudeDelta:   0.06,
  longitudeDelta:  0.04,
};

// ─── Pulse animation ─────────────────────────────────────────────────────────

function PulseDot({ color }: { color: string }) {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.8,
          duration: 900,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 600,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [pulse]);

  return (
    <View style={styles.dotWrap}>
      <Animated.View
        style={[
          styles.pulsRing,
          { borderColor: color, transform: [{ scale: pulse }] },
        ]}
      />
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  );
}

// ─── Props ───────────────────────────────────────────────────────────────────

interface LiveMapModalProps {
  visible:       boolean;
  onClose:       () => void;
  onStopSharing: () => void;
  myPosition:    LivePosition | null;
  otherPosition: LivePosition | null;
  otherName:     string;
  otherPhoto:    string;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function LiveMapModal({
  visible,
  onClose,
  onStopSharing,
  myPosition,
  otherPosition,
  otherName,
  otherPhoto,
}: LiveMapModalProps) {
  const mapRef = useRef<MapView>(null);

  // Fit map to show both markers when positions update
  useEffect(() => {
    if (!mapRef.current || !myPosition || !otherPosition) return;
    mapRef.current.fitToCoordinates(
      [
        { latitude: myPosition.latitude,    longitude: myPosition.longitude },
        { latitude: otherPosition.latitude, longitude: otherPosition.longitude },
      ],
      { edgePadding: { top: 80, right: 80, bottom: 80, left: 80 }, animated: true },
    );
  }, [myPosition?.latitude, myPosition?.longitude, otherPosition?.latitude, otherPosition?.longitude]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container} edges={['top']}>

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeBtnText}>‹ Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Live Map</Text>
          <TouchableOpacity onPress={onStopSharing} style={styles.stopBtn}>
            <Text style={styles.stopBtnText}>Stop</Text>
          </TouchableOpacity>
        </View>

        {/* Map */}
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_DEFAULT}
          initialRegion={CRYSTAL_CENTER}
          showsUserLocation={false}
          showsCompass={false}
          showsScale={false}
          mapType="terrain"
        >
          {/* My position — pastel blue */}
          {myPosition && (
            <Marker
              coordinate={{ latitude: myPosition.latitude, longitude: myPosition.longitude }}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={false}
            >
              <View style={styles.markerWrap}>
                <PulseDot color="#7EB6D9" />
                <View style={styles.labelWrap}>
                  <Text style={[styles.labelText, styles.labelTextMe]}>You</Text>
                  <Text style={styles.snappedText}>{myPosition.snappedTo}</Text>
                </View>
              </View>
            </Marker>
          )}

          {/* Other user — pastel coral */}
          {otherPosition && (
            <Marker
              coordinate={{ latitude: otherPosition.latitude, longitude: otherPosition.longitude }}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={false}
            >
              <View style={styles.markerWrap}>
                <View style={styles.otherDotWrap}>
                  {otherPhoto ? (
                    <Image
                      source={{ uri: otherPhoto }}
                      style={styles.otherThumb}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.otherThumb, styles.otherThumbPlaceholder]}>
                      <Text style={styles.otherThumbInitial}>{otherName[0] ?? '?'}</Text>
                    </View>
                  )}
                  <View style={styles.otherDotBadge} />
                </View>
                <View style={styles.labelWrap}>
                  <Text style={[styles.labelText, styles.labelTextOther]}>{otherName}</Text>
                  <Text style={styles.snappedText}>{otherPosition.snappedTo}</Text>
                </View>
              </View>
            </Marker>
          )}
        </MapView>

        {/* Status bar */}
        <View style={styles.statusBar}>
          <View style={styles.statusDot} />
          <Text style={styles.statusText}>Live · updates every 10–60 seconds</Text>
        </View>

      </SafeAreaView>
    </Modal>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const DOT_SIZE = 18;
const RING_SIZE = DOT_SIZE + 12;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EDF0F2',
    backgroundColor: '#FFFFFF',
  },
  closeBtn:     { width: 60 },
  closeBtnText: { fontSize: 17, color: '#7EB6D9', fontWeight: '500' },
  headerTitle:  { fontSize: 17, fontWeight: '600', color: '#2D3436' },
  stopBtn:      { width: 60, alignItems: 'flex-end' },
  stopBtnText:  { fontSize: 15, color: '#E07B6A', fontWeight: '600' },

  map: { flex: 1 },

  // Pulse dot (me)
  dotWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulsRing: {
    position: 'absolute',
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: 2,
    opacity: 0.5,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },

  // Other user thumbnail
  otherDotWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  otherThumb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#E07B6A',
    backgroundColor: '#FAE0DA',
  },
  otherThumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  otherThumbInitial: { fontSize: 14, color: '#E07B6A', fontWeight: '600' },
  otherDotBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E07B6A',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },

  // Marker label
  markerWrap: { alignItems: 'center', gap: 4 },
  labelWrap:  { alignItems: 'center', gap: 1 },
  labelText:  { fontSize: 12, fontWeight: '700' },
  labelTextMe:    { color: '#3A7CA5' },
  labelTextOther: { color: '#C55A44' },
  snappedText: { fontSize: 10, color: '#636E72', fontWeight: '500' },

  // Status bar
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EDF0F2',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#81C9A3',
  },
  statusText: { fontSize: 12, color: '#636E72', fontWeight: '500' },
});
