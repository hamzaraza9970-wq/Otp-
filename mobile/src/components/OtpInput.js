import React, { forwardRef, useRef } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

const OtpInput = forwardRef(function OtpInput({ value, onChange, disabled }, ref) {
  const inputs = useRef([]);

  const setAt = (index, digit) => {
    const clean = digit.replace(/\D/g, "");
    const characters = value.padEnd(6, " ").split("");
    characters[index] = clean.slice(-1) || " ";
    onChange(characters.join("").replace(/ /g, "").slice(0, 6));

    if (clean && index < 5) {
      inputs.current[index + 1]?.focus();
    }
  };

  const handleKey = (index, key) => {
    if (key === "Backspace" && index > 0 && !value[index]) {
      inputs.current[index - 1]?.focus();
    }
  };

  return (
    <View style={styles.row}>
      {Array.from({ length: 6 }).map((_, index) => (
        <TextInput
          ref={(element) => {
            inputs.current[index] = element;
            if (index === 0 && ref) {
              if (typeof ref === "function") ref(element);
              else ref.current = element;
            }
          }}
          key={index}
          value={value[index] || ""}
          onChangeText={(text) => setAt(index, text)}
          onKeyPress={({ nativeEvent }) => handleKey(index, nativeEvent.key)}
          editable={!disabled}
          style={[styles.input, value[index] && styles.filled]}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={1}
          selectTextOnFocus
          accessibilityLabel={`OTP digit ${index + 1}`}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
  },
  input: {
    width: 48,
    height: 58,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    textAlign: "center",
    fontSize: 22,
    fontWeight: "700",
    color: "#0F172A",
  },
  filled: {
    borderColor: "#2563EB",
  },
});

export default OtpInput;
