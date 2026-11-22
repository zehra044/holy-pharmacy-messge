import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../lib/auth';

export default function HomeScreen() {
  const { user, logout } = useAuth();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome, {user?.fullName}</Text>
      <Text style={styles.role}>{user?.role}</Text>
      <Text style={styles.note}>Customers are coming next.</Text>

      <Pressable style={styles.button} onPress={logout}>
        <Text style={styles.buttonText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 24 },
  title: { fontSize: 24, fontWeight: '700' },
  role: { fontSize: 15, color: '#0a7c5a', fontWeight: '600' },
  note: { fontSize: 15, color: '#667', marginBottom: 16 },
  button: { backgroundColor: '#333', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 28 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});