import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { countryByCode, searchCountries } from "@bunny/shared";
import { ui } from "./ui";

export function CountryPicker({
  value,
  onChange,
  allowEmpty = false,
}: {
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
}) {
  const [query, setQuery] = useState("");
  const selected = value ? countryByCode(value) : undefined;
  const matches = useMemo(() => searchCountries(query).slice(0, 12), [query]);

  return (
    <View style={{ gap: 8 }}>
      <Text style={ui.muted}>
        {selected ? `${selected.name} (${selected.code}) · ${selected.currency}` : allowEmpty ? "All countries" : "Choose a country"}
      </Text>
      <TextInput
        style={ui.input}
        placeholder="Search countries"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />
      <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
        {allowEmpty ? (
          <Pressable style={ui.btnSecondary} onPress={() => onChange("")}>
            <Text style={ui.btnSecondaryText}>{value ? "All countries" : "✓ All countries"}</Text>
          </Pressable>
        ) : null}
        {matches.map((country) => (
          <Pressable key={country.code} style={ui.btnSecondary} onPress={() => onChange(country.code)}>
            <Text style={ui.btnSecondaryText}>
              {country.code === value ? "✓ " : ""}
              {country.name} ({country.code}) · {country.currency}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
