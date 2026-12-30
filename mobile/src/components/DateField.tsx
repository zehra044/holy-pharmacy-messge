import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatDateDisplay, parseDateDisplay } from '../lib/date';

type DateFieldProps = {
  value: string;
  onChange: (value: string) => void;
  maximumDate?: Date;
  disabled?: boolean;
};

function parseDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function formatDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function DateField({ value, onChange, maximumDate, disabled = false }: DateFieldProps) {
  const [visible, setVisible] = useState(false);
  const [webValue, setWebValue] = useState(() => formatDateDisplay(value));

  function handleValueChange(_event: DateTimePickerChangeEvent, selectedDate?: Date) {
    if (!selectedDate || Number.isNaN(selectedDate.getTime())) return;
    onChange(formatDate(selectedDate));
  }

  function handleDismiss() {
    setVisible(false);
  }

  function openPicker() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: parseDate(value),
        mode: 'date',
        display: 'default',
        maximumDate,
        onValueChange: handleValueChange,
      });
      return;
    }

    setVisible((current) => !current);
  }

  if (Platform.OS === 'web') {
    return (
      <TextInput
        style={styles.webInput}
        value={webValue}
        onChangeText={(input) => {
          setWebValue(input);
          const parsed = parseDateDisplay(input);
          if (parsed) onChange(parsed);
        }}
        placeholder="DD/MM/YYYY"
        maxLength={10}
        editable={!disabled}
      />
    );
  }

  return (
    <View>
      <Pressable
        style={[styles.field, disabled && styles.disabled]}
        onPress={openPicker}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Choose date, currently ${value}`}
      >
        <Text style={styles.fieldValue}>
          {formatDateDisplay(value)}
        </Text>
        <Text style={styles.fieldHint}>{visible ? 'Close calendar' : 'Change date'}</Text>
      </Pressable>
      {visible ? (
        Platform.OS === 'ios' ? (
          <View style={styles.pickerPanel}>
            <DateTimePicker
              value={parseDate(value)}
              mode="date"
              display="spinner"
              themeVariant="light"
              textColor="#1d3025"
              maximumDate={maximumDate}
              onValueChange={handleValueChange}
              onDismiss={handleDismiss}
            />
            <Pressable style={styles.doneButton} onPress={() => setVisible(false)}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>
        ) : null
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  webInput: { backgroundColor: '#f8faf8', borderColor: '#e2e8e3', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: '#1d3025', fontSize: 14, marginBottom: 11 },
  field: { minHeight: 46, backgroundColor: '#f8faf8', borderColor: '#e2e8e3', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, marginBottom: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldValue: { color: '#1d3025', fontSize: 14, fontWeight: '600' },
  fieldHint: { color: '#4169e1', fontSize: 12, fontWeight: '700' },
  pickerPanel: { backgroundColor: '#fff', borderColor: '#e2e8e3', borderWidth: 1, borderRadius: 12, marginBottom: 11, overflow: 'hidden' },
  doneButton: { alignItems: 'center', padding: 11, borderTopColor: '#e9eeea', borderTopWidth: 1 },
  doneText: { color: '#4169e1', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
