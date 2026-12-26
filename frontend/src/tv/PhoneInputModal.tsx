import React, { useMemo } from "react";
import { ActivityIndicator, Modal, StyleSheet, Text, View } from "react-native";
import { FocusPressable } from "@/src/components/FocusPressable";
// @ts-ignore - plain JS without types
import QRCode from "qrcode-terminal/vendor/QRCode";
// @ts-ignore - plain JS without types
import QRErrorCorrectLevel from "qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel";

/** One SVG path for all dark squares. */
function qrPath(text: string): { path: string; size: number } {
  const qr = new QRCode(-1, QRErrorCorrectLevel.M);
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { path, size };
}

/** The QR code that opens the typing page on a phone (Samsung TV). */
export function PhoneInputModal({ title, address, onClose }: { title: string; address: string | null; onClose: () => void }) {
  const qr = useMemo(() => (address ? qrPath(address) : null), [address]);
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <View style={styles.back}>
        <View style={styles.box} testID="phone-input">
          <View style={styles.code}>
            {qr ? (
              <svg width={300} height={300} viewBox={`-3 -3 ${qr.size + 6} ${qr.size + 6}`} shapeRendering="crispEdges">
                <path d={qr.path} fill="#000" />
              </svg>
            ) : address === null ? (
              <ActivityIndicator size="large" color="#000" />
            ) : (
              <Text style={styles.failed}>Açılamadı. TV&apos;nin ağa bağlı olduğuna bakıp tekrar dene.</Text>
            )}
          </View>
          <View style={styles.side}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.step}>1. Telefonun, TV ile aynı Wi-Fi ağına bağlı olsun.</Text>
            <Text style={styles.step}>2. Telefonun kamerasıyla kodu okut.</Text>
            <Text style={styles.step}>3. Açılan sayfada yaz, TV&apos;ye gelsin.</Text>
            {!!address && (
              <View>
                <Text style={styles.small}>Kod okunmazsa telefonda bu adresi aç:</Text>
                <Text style={styles.address} testID="phone-address">{address.replace("http://", "")}</Text>
              </View>
            )}
            <FocusPressable onPress={onClose} style={styles.close} testID="phone-input-close">
              <Text style={styles.closeText}>Kapat</Text>
            </FocusPressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: "rgba(0,0,0,0.82)", alignItems: "center", justifyContent: "center" },
  box: { flexDirection: "row", gap: 44, padding: 40, borderRadius: 24, backgroundColor: "#1A1A1A", alignItems: "center" },
  code: { width: 320, height: 320, borderRadius: 16, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  failed: { color: "#111", fontSize: 18, fontWeight: "600", textAlign: "center", padding: 24 },
  side: { width: 520, gap: 14 },
  title: { color: "#fff", fontSize: 30, fontWeight: "800", marginBottom: 6 },
  step: { color: "#D4D4D8", fontSize: 20 },
  small: { color: "#9CA3AF", fontSize: 16, marginTop: 6 },
  address: { color: "#fff", fontSize: 24, fontWeight: "700", marginTop: 4 },
  close: { alignSelf: "flex-start", marginTop: 14, paddingHorizontal: 30, paddingVertical: 12, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.1)" },
  closeText: { color: "#fff", fontSize: 19, fontWeight: "700" },
});
