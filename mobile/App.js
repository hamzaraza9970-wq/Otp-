import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import OtpInput from "./src/components/OtpInput";
import { api } from "./src/api";
import { COUNTRIES } from "./src/countries";

const STEP_NAMES = [
  "Primary Signup Verification",
  "Device / Session Verification",
  "Two-Step Verification / 2FA Setup",
  "Recovery / Security Pin Verification",
  "Final Confirmation",
  "Optional Final Confirmation",
];

function Toast({ toast, onHide }) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onHide, 3200);
    return () => clearTimeout(timer);
  }, [toast, onHide]);

  if (!toast) return null;
  return (
    <View
      style={[
        styles.toast,
        toast.type === "error" ? styles.toastError : styles.toastSuccess,
      ]}
    >
      <Ionicons
        name={toast.type === "error" ? "alert-circle" : "checkmark-circle"}
        size={20}
        color="#FFFFFF"
      />
      <Text style={styles.toastText}>{toast.text}</Text>
    </View>
  );
}

function Header({ onDashboard, onAdmin, title = "Secure Verify" }) {
  return (
    <View style={styles.header}>
      <View style={styles.brandMark}>
        <Ionicons name="shield-checkmark" size={20} color="#2563EB" />
      </View>
      <Text style={styles.headerTitle}>{title}</Text>
      <View style={styles.headerActions}>
        <Pressable
          onPress={onDashboard}
          style={styles.iconButton}
          accessibilityLabel="Open session log"
        >
          <Ionicons name="analytics-outline" size={21} color="#0F172A" />
        </Pressable>
        <Pressable
          onPress={onAdmin}
          style={styles.iconButton}
          accessibilityLabel="Open admin settings"
        >
          <Ionicons name="settings-outline" size={21} color="#0F172A" />
        </Pressable>
      </View>
    </View>
  );
}

export default function App() {
  const [country, setCountry] = useState(COUNTRIES[0]);
  const [countryModal, setCountryModal] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [countdown, setCountdown] = useState(15);
  const [dashboardVisible, setDashboardVisible] = useState(false);
  const [adminVisible, setAdminVisible] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminPin, setAdminPin] = useState("");
  const [logs, setLogs] = useState([]);
  const [config, setConfig] = useState(null);
  const [testPhone, setTestPhone] = useState("");
  const otpRef = useRef(null);

  useEffect(() => {
    if (!session || countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown, session]);

  useEffect(() => {
    if (session && otp.length === 6) setError("");
  }, [otp, session]);

  useEffect(() => {
    if (!dashboardVisible || !session) return;
    let active = true;
    const load = async () => {
      try {
        const data = await api.getLogs(session.session_id);
        if (active) {
          setSession(data.session);
          setLogs(data.logs);
        }
      } catch (value) {
        setToast({ type: "error", text: value.message });
      }
    };
    load();
    const timer = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [dashboardVisible, session?.session_id]);

  const notify = (text, type = "success") => setToast({ text, type });

  const startVerification = async () => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 7) {
      setError("Enter a valid phone number");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await api.startSession(`${country.code}${digits}`);
      setSession(data.session);
      setOtp("");
      setCountdown(15);
      if (data.delivery?.code) {
        notify(`Demo OTP: ${data.delivery.code}`);
      } else {
        notify("OTP #1 sent");
      }
      setTimeout(() => otpRef.current?.focus(), 300);
    } catch (value) {
      setError(value.message);
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async () => {
    if (otp.length !== 6) {
      setError("Enter all 6 digits");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await api.verifyOtp(session.session_id, otp);
      setSession(data.session);
      setOtp("");
      if (data.session.status === "completed") {
        notify("Verification complete");
      } else {
        setCountdown(15);
        if (data.delivery?.code) notify(`Demo OTP: ${data.delivery.code}`);
        else notify(`OTP #${data.session.current_step} sent`);
        setTimeout(() => otpRef.current?.focus(), 300);
      }
    } catch (value) {
      setError(value.message);
    } finally {
      setLoading(false);
    }
  };

  const resendOtp = async () => {
    if (countdown > 0) return;
    setLoading(true);
    setError("");
    try {
      const data = await api.resendOtp(session.session_id);
      setSession(data.session);
      setOtp("");
      setCountdown(15);
      if (data.delivery?.code) notify(`Demo OTP: ${data.delivery.code}`);
      else notify("A new OTP was sent");
    } catch (value) {
      setError(value.message);
    } finally {
      setLoading(false);
    }
  };

  const skipStep = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.skipSession(session.session_id);
      setSession(data.session);
      setOtp("");
      if (data.session.status === "completed") notify("Verification complete");
      else {
        setCountdown(15);
        if (data.delivery?.code) notify(`Demo OTP: ${data.delivery.code}`);
        else notify(`Moved to step ${data.session.current_step}`);
      }
    } catch (value) {
      setError(value.message);
    } finally {
      setLoading(false);
    }
  };

  const openAdmin = async () => {
    setAdminVisible(true);
    setAdminUnlocked(false);
  };

  const unlockAdmin = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.getAdminConfig(adminPin);
      setConfig(data);
      setAdminUnlocked(true);
    } catch (value) {
      setError(value.message);
    } finally {
      setLoading(false);
    }
  };

  const saveConfig = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.updateAdminConfig(adminPin, config);
      setConfig(data);
      notify("Gateway settings saved");
    } catch (value) {
      setError(value.message);
    } finally {
      setLoading(false);
    }
  };

  const testSms = async () => {
    if (!testPhone) {
      setError("Enter a phone number to test");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await api.testSms(adminPin, testPhone);
      notify(data.message);
    } catch (value) {
      setError(value.message);
    } finally {
      setLoading(false);
    }
  };

  const resetFlow = () => {
    setSession(null);
    setOtp("");
    setPhone("");
    setError("");
  };

  const renderPhoneStep = () => (
    <ScrollView contentContainerStyle={styles.phoneContainer} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="phone-portrait-outline" size={34} color="#2563EB" />
        </View>
        <Text style={styles.heroTitle}>Verify your phone</Text>
        <Text style={styles.heroSubtitle}>
          Enter your number to begin the 6-step verification process.
        </Text>
      </View>

      <Text style={styles.label}>Phone number</Text>
      <View style={styles.phoneRow}>
        <Pressable
          onPress={() => {
            setCountrySearch("");
            setCountryModal(true);
          }}
          style={styles.countryButton}
          accessibilityLabel="Select country code"
        >
          <Text style={styles.flag}>{country.flag}</Text>
          <Text style={styles.countryCode}>{country.code}</Text>
          <Ionicons name="chevron-down" size={16} color="#64748B" />
        </Pressable>
        <TextInput
          value={phone}
          onChangeText={(text) => {
            setPhone(text.replace(/[^\d\s-]/g, ""));
            setError("");
          }}
          placeholder="555 000 1234"
          placeholderTextColor="#94A3B8"
          keyboardType="phone-pad"
          style={[styles.input, styles.phoneInput]}
          accessibilityLabel="Phone number"
        />
      </View>

      {error ? <Text style={styles.inlineError}>{error}</Text> : null}
      <Pressable
        onPress={startVerification}
        disabled={loading}
        style={[styles.primaryButton, loading && styles.disabledButton]}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Text style={styles.primaryButtonText}>Start Verification</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </>
        )}
      </Pressable>
      <Text style={styles.securityNote}>
        <Ionicons name="lock-closed" size={12} color="#64748B" /> Secure, encrypted verification
      </Text>
    </ScrollView>
  );

  const renderOtpStep = () => {
    const completed = session.status === "completed";
    const step = session.current_step;
    const progress = completed ? 100 : ((step - 1) / session.total_steps) * 100;
    return (
      <ScrollView contentContainerStyle={styles.otpContainer} keyboardShouldPersistTaps="handled">
        <View style={styles.progressMeta}>
          <Text style={styles.stepLabel}>
            {completed ? "Complete" : `Step ${step} of ${session.total_steps}`}
          </Text>
          <Text style={styles.percent}>{completed ? "100%" : `${Math.round(progress)}%`}</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${completed ? 100 : progress}%` }]} />
        </View>

        {completed ? (
          <View style={styles.completeCard}>
            <View style={styles.completeIcon}>
              <Ionicons name="checkmark" size={42} color="#FFFFFF" />
            </View>
            <Text style={styles.heroTitle}>Verification complete</Text>
            <Text style={styles.heroSubtitle}>
              Your phone number and all verification steps are confirmed.
            </Text>
            <Pressable onPress={resetFlow} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Verify Another Number</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.otpHeader}>
              <View style={styles.stepBadge}><Text style={styles.stepBadgeText}>{step}</Text></View>
              <Text style={styles.otpTitle}>{STEP_NAMES[step - 1]}</Text>
              <Text style={styles.otpSubtitle}>
                Enter the 6-digit code sent to {session.phone}
              </Text>
            </View>
            <OtpInput ref={otpRef} value={otp} onChange={setOtp} disabled={loading} />
            {error ? <Text style={styles.inlineError}>{error}</Text> : null}
            <Pressable
              onPress={verifyOtp}
              disabled={loading}
              style={[styles.primaryButton, loading && styles.disabledButton]}
            >
              {loading ? <ActivityIndicator color="#FFFFFF" /> : (
                <>
                  <Text style={styles.primaryButtonText}>Verify & Continue</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </>
              )}
            </Pressable>

            <View style={styles.secondaryActions}>
              <Pressable
                onPress={resendOtp}
                disabled={countdown > 0 || loading}
                style={styles.textButton}
              >
                <Ionicons name="refresh" size={17} color={countdown > 0 ? "#94A3B8" : "#2563EB"} />
                <Text style={[styles.textButtonText, countdown > 0 && styles.disabledText]}>
                  {countdown > 0 ? `Resend OTP in ${countdown}s` : "Resend OTP"}
                </Text>
              </Pressable>
              <Pressable onPress={skipStep} disabled={loading} style={styles.textButton}>
                <Text style={styles.textButtonText}>Skip / Continue</Text>
                <Ionicons name="arrow-forward" size={17} color="#2563EB" />
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    );
  };

  const normalizedCountrySearch = countrySearch.trim().toLowerCase();
  const filteredCountries = COUNTRIES.filter((item) =>
    item.name.toLowerCase().includes(normalizedCountrySearch) ||
    item.code.replace("+", "").includes(normalizedCountrySearch.replace("+", ""))
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <Header
        onDashboard={() => setDashboardVisible(true)}
        onAdmin={openAdmin}
      />
      {!session ? renderPhoneStep() : renderOtpStep()}
      <Toast toast={toast} onHide={() => setToast(null)} />

      <Modal visible={countryModal} transparent animationType="fade">
        <Pressable style={styles.modalBackdrop} onPress={() => setCountryModal(false)}>
          <View style={styles.bottomSheet}>
            <Text style={styles.modalTitle}>Select country</Text>
            <TextInput
              value={countrySearch}
              onChangeText={setCountrySearch}
              placeholder="Search country or dial code"
              placeholderTextColor="#94A3B8"
              style={styles.countrySearch}
              autoCorrect={false}
            />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.countryList}
            >
              {filteredCountries.map((item) => (
                <Pressable
                  key={`${item.name}-${item.code}`}
                  onPress={() => {
                    setCountry(item);
                    setCountrySearch("");
                    setCountryModal(false);
                  }}
                  style={styles.countryRow}
                >
                  <Text style={styles.flag}>{item.flag}</Text>
                  <Text style={styles.countryName}>{item.name}</Text>
                  <Text style={styles.countryCode}>{item.code}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={dashboardVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, styles.dashboardCard]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Session Log</Text>
              <Pressable onPress={() => setDashboardVisible(false)} style={styles.iconButton}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </Pressable>
            </View>
            {session ? (
              <>
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>Phone</Text>
                    <Text style={styles.summaryValue}>{session.phone}</Text>
                  </View>
                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>Progress</Text>
                    <Text style={styles.summaryValue}>
                      {session.status === "completed"
                        ? "Complete"
                        : `Step ${session.current_step} of ${session.total_steps}`}
                    </Text>
                  </View>
                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>Triggered</Text>
                    <Text style={styles.summaryValue}>{session.triggered_count}</Text>
                  </View>
                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>Verified</Text>
                    <Text style={styles.summaryValue}>{session.verified_count}</Text>
                  </View>
                </View>
                <Text style={styles.logsTitle}>Attempt history</Text>
                <ScrollView style={styles.logsList}>
                  {logs.map((item, index) => (
                    <View key={`${item.created_at}-${index}`} style={styles.logRow}>
                      <View
                        style={[
                          styles.logDot,
                          item.result === "failed"
                            ? styles.logDotError
                            : item.result === "success"
                              ? styles.logDotSuccess
                              : styles.logDotNeutral,
                        ]}
                      />
                      <View style={styles.logContent}>
                        <Text style={styles.logTitle}>
                          Step {item.step || "-"} · {item.action}
                        </Text>
                        <Text style={styles.logMessage}>{item.message}</Text>
                        <Text style={styles.logTime}>
                          {new Date(item.created_at * 1000).toLocaleString()}
                        </Text>
                      </View>
                    </View>
                  ))}
                  {logs.length === 0 && (
                    <Text style={styles.emptyText}>No attempt history yet</Text>
                  )}
                </ScrollView>
              </>
            ) : (
              <Text style={styles.emptyText}>Start a session to view live logs.</Text>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={adminVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, styles.adminCard]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Admin / Gateway</Text>
              <Pressable
                onPress={() => {
                  setAdminVisible(false);
                  setError("");
                }}
                style={styles.iconButton}
              >
                <Ionicons name="close" size={22} color="#0F172A" />
              </Pressable>
            </View>
            {!adminUnlocked ? (
              <View style={styles.pinForm}>
                <Text style={styles.formSubtitle}>Enter your admin PIN</Text>
                <TextInput
                  value={adminPin}
                  onChangeText={setAdminPin}
                  placeholder="Admin PIN"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  keyboardType="number-pad"
                  style={styles.input}
                />
                {error ? <Text style={styles.inlineError}>{error}</Text> : null}
                <Pressable onPress={unlockAdmin} style={styles.primaryButton}>
                  {loading ? <ActivityIndicator color="#FFFFFF" /> : (
                    <Text style={styles.primaryButtonText}>Unlock Settings</Text>
                  )}
                </Pressable>
              </View>
            ) : (
              <ScrollView style={styles.settingsForm} keyboardShouldPersistTaps="handled">
                <Text style={styles.formSubtitle}>Gateway mode</Text>
                <View style={styles.segmented}>
                  {["MOCK", "LIVE"].map((mode) => (
                    <Pressable
                      key={mode}
                      onPress={() => setConfig({ ...config, mode })}
                      style={[
                        styles.segment,
                        config.mode === mode && styles.segmentActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          config.mode === mode && styles.segmentTextActive,
                        ]}
                      >
                        {mode}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Gateway Webhook URL</Text>
                <TextInput
                  value={config.webhook_url}
                  onChangeText={(value) => setConfig({ ...config, webhook_url: value })}
                  style={styles.input}
                  placeholder="https://gateway.example.com/send"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  keyboardType="url"
                />
                <Text style={styles.label}>API Key</Text>
                <TextInput
                  value={config.api_key || ""}
                  onChangeText={(value) => setConfig({ ...config, api_key: value })}
                  style={styles.input}
                  placeholder="Optional / live gateway key"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  autoCapitalize="none"
                />
                <Text style={styles.label}>Sender ID</Text>
                <TextInput
                  value={config.sender_id}
                  onChangeText={(value) => setConfig({ ...config, sender_id: value })}
                  style={styles.input}
                  placeholder="OTP"
                  placeholderTextColor="#94A3B8"
                />
                <Text style={styles.formSubtitle}>HTTP Method</Text>
                <View style={styles.segmented}>
                  {["GET", "POST"].map((method) => (
                    <Pressable
                      key={method}
                      onPress={() => setConfig({ ...config, http_method: method })}
                      style={[
                        styles.segment,
                        config.http_method === method && styles.segmentActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          config.http_method === method && styles.segmentTextActive,
                        ]}
                      >
                        {method}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable onPress={saveConfig} style={styles.primaryButton}>
                  {loading ? <ActivityIndicator color="#FFFFFF" /> : (
                    <Text style={styles.primaryButtonText}>Save Gateway Settings</Text>
                  )}
                </Pressable>

                <View style={styles.testCard}>
                  <Text style={styles.formSubtitle}>Test SMS Connection</Text>
                  <TextInput
                    value={testPhone}
                    onChangeText={setTestPhone}
                    style={styles.input}
                    placeholder="+1 555 000 1234"
                    placeholderTextColor="#94A3B8"
                    keyboardType="phone-pad"
                  />
                  {error ? <Text style={styles.inlineError}>{error}</Text> : null}
                  <Pressable onPress={testSms} style={styles.secondaryButton}>
                    <Ionicons name="send-outline" size={18} color="#2563EB" />
                    <Text style={styles.secondaryButtonText}>Test SMS Connection</Text>
                  </Pressable>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight || 24 : 0,
  },
  header: {
    height: Platform.OS === "android" ? 64 : 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { marginLeft: 10, flex: 1, fontSize: 17, fontWeight: "800", color: "#0F172A" },
  headerActions: { flexDirection: "row", gap: 6 },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
  },
  phoneContainer: { flexGrow: 1, padding: 24, justifyContent: "center" },
  otpContainer: { flexGrow: 1, padding: 24 },
  hero: { alignItems: "center", marginBottom: 34 },
  heroIcon: {
    width: 78,
    height: 78,
    borderRadius: 24,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  heroTitle: { fontSize: 27, fontWeight: "800", color: "#0F172A", textAlign: "center" },
  heroSubtitle: {
    marginTop: 8,
    maxWidth: 310,
    fontSize: 15,
    lineHeight: 22,
    color: "#64748B",
    textAlign: "center",
  },
  label: { marginBottom: 8, fontSize: 14, fontWeight: "700", color: "#334155" },
  phoneRow: { flexDirection: "row", gap: 8 },
  countryButton: {
    height: 54,
    minWidth: 112,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  flag: { fontSize: 21 },
  countryCode: { fontSize: 15, fontWeight: "700", color: "#334155" },
  input: {
    height: 54,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    fontSize: 16,
    color: "#0F172A",
  },
  phoneInput: { flex: 1 },
  primaryButton: {
    height: 56,
    marginTop: 18,
    borderRadius: 12,
    backgroundColor: "#2563EB",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  disabledButton: { opacity: 0.65 },
  securityNote: { marginTop: 16, color: "#64748B", textAlign: "center", fontSize: 12 },
  inlineError: { marginTop: 8, color: "#DC2626", fontSize: 13, fontWeight: "600" },
  progressMeta: { marginTop: 6, flexDirection: "row", justifyContent: "space-between" },
  stepLabel: { fontSize: 13, fontWeight: "800", color: "#2563EB" },
  percent: { fontSize: 13, fontWeight: "700", color: "#64748B" },
  progressTrack: {
    height: 7,
    marginTop: 8,
    borderRadius: 99,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 99, backgroundColor: "#2563EB" },
  otpHeader: { alignItems: "center", marginTop: 38, marginBottom: 24 },
  stepBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  stepBadgeText: { color: "#2563EB", fontSize: 18, fontWeight: "900" },
  otpTitle: { fontSize: 21, fontWeight: "800", color: "#0F172A", textAlign: "center" },
  otpSubtitle: { marginTop: 8, color: "#64748B", textAlign: "center", lineHeight: 21 },
  secondaryActions: {
    marginTop: 18,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  textButton: { height: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  textButtonText: { color: "#2563EB", fontSize: 14, fontWeight: "700" },
  disabledText: { color: "#94A3B8" },
  completeCard: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 50 },
  completeIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "#16A34A",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  toast: {
    position: "absolute",
    left: 18,
    right: 18,
    bottom: 24,
    minHeight: 48,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 9,
    elevation: 8,
  },
  toastSuccess: { backgroundColor: "#0F172A" },
  toastError: { backgroundColor: "#DC2626" },
  toastText: { flex: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.48)",
    justifyContent: "flex-end",
  },
  bottomSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    maxHeight: "88%",
  },
  modalTitle: { fontSize: 20, fontWeight: "800", color: "#0F172A" },
  countrySearch: {
    height: 48,
    marginTop: 14,
    marginBottom: 4,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    color: "#0F172A",
  },
  countryList: { maxHeight: 460 },
  countryRow: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  countryName: { flex: 1, marginLeft: 12, color: "#334155", fontSize: 15 },
  modalCard: {
    maxHeight: "88%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  dashboardCard: { minHeight: "68%", padding: 20 },
  adminCard: { minHeight: "72%", padding: 20 },
  modalHeader: {
    height: 48,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  summaryGrid: { marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  summaryItem: {
    width: "48.5%",
    minHeight: 72,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
  },
  summaryLabel: { color: "#64748B", fontSize: 12, fontWeight: "700" },
  summaryValue: { marginTop: 6, color: "#0F172A", fontSize: 15, fontWeight: "800" },
  logsTitle: { marginTop: 18, marginBottom: 8, fontSize: 15, fontWeight: "800", color: "#334155" },
  logsList: { flex: 1 },
  logRow: { flexDirection: "row", paddingVertical: 10 },
  logDot: { width: 10, height: 10, borderRadius: 5, marginTop: 5, marginRight: 10 },
  logDotSuccess: { backgroundColor: "#16A34A" },
  logDotError: { backgroundColor: "#DC2626" },
  logDotNeutral: { backgroundColor: "#94A3B8" },
  logContent: { flex: 1 },
  logTitle: { color: "#0F172A", fontSize: 14, fontWeight: "800", textTransform: "capitalize" },
  logMessage: { marginTop: 3, color: "#64748B", fontSize: 13 },
  logTime: { marginTop: 3, color: "#94A3B8", fontSize: 11 },
  emptyText: { color: "#64748B", textAlign: "center", marginTop: 30 },
  pinForm: { marginTop: 20 },
  formSubtitle: { marginBottom: 10, color: "#334155", fontSize: 15, fontWeight: "800" },
  settingsForm: { marginTop: 10 },
  segmented: {
    height: 48,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
    flexDirection: "row",
    padding: 4,
    marginBottom: 16,
  },
  segment: { flex: 1, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  segmentActive: { backgroundColor: "#FFFFFF", elevation: 1 },
  segmentText: { color: "#64748B", fontWeight: "800" },
  segmentTextActive: { color: "#2563EB" },
  testCard: {
    marginTop: 16,
    marginBottom: 30,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingTop: 16,
  },
  secondaryButton: {
    height: 52,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#BFDBFE",
    backgroundColor: "#EFF6FF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryButtonText: { color: "#2563EB", fontSize: 15, fontWeight: "800" },
});
