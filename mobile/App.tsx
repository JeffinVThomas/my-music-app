import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppShell } from './src/navigation/AppShell';
import { MusicProvider } from './src/state/MusicContext';

export default function App() {
  return (
    <SafeAreaProvider>
      <MusicProvider>
        <StatusBar style="light" />
        <AppShell />
      </MusicProvider>
    </SafeAreaProvider>
  );
}
