import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMusic } from '../state/MusicContext';
import { colors, radius, sharedStyles, spacing, typography } from '../theme';

export function LoginScreen({ initialUsername = '', onCancel }: { initialUsername?: string; onCancel?: () => void } = {}) {
  const { signIn } = useMusic();
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    if (!username.trim() || !password) {
      setError('Enter both username and password');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await signIn(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient
      colors={['rgba(29, 185, 84, 0.25)', colors.bgBase, colors.bgBase]}
      locations={[0, 0.4, 1]}
      style={styles.flex}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Ionicons name="musical-notes" size={34} color={colors.spotifyGreenDark} />
          </View>
          <Text style={typography.hero}>Music Vault</Text>
          <Text style={typography.body}>Your private 667-track cloud player</Text>
        </View>

        <View style={styles.formCard}>
          <View style={styles.field}>
            <Text style={typography.caption}>Username</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Username"
              placeholderTextColor={colors.textMuted}
              style={sharedStyles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={typography.caption}>Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Password"
              placeholderTextColor={colors.textMuted}
              style={sharedStyles.input}
            />
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}

          <TouchableOpacity
            disabled={loading}
            onPress={handleLogin}
            style={[sharedStyles.primaryPill, styles.submitBtn]}
          >
            {loading ? (
              <ActivityIndicator color={colors.spotifyGreenDark} />
            ) : (
              <Text style={styles.submitText}>Sign In</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={[typography.caption, styles.footer]}>
          Your session is stored securely on your phone.
        </Text>
        {onCancel && (
          <TouchableOpacity onPress={onCancel} accessibilityRole="button">
            <Text style={[typography.caption, styles.footer]}>Keep listening offline</Text>
          </TouchableOpacity>
        )}
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
  },
  brand: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  logo: {
    width: 68,
    height: 68,
    borderRadius: radius.lg,
    backgroundColor: colors.spotifyGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  formCard: {
    ...sharedStyles.card,
    gap: spacing.md,
  },
  field: {
    gap: 6,
  },
  errorText: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  submitBtn: {
    paddingVertical: 13,
    marginTop: spacing.xs,
  },
  submitText: {
    ...sharedStyles.primaryPillText,
    fontSize: 15,
  },
  footer: {
    textAlign: 'center',
    color: colors.textMuted,
  },
});
