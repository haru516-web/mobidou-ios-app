import React, { useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import { Button } from '../components';

/** The distinct "restore purchases" button the App Store requires (guideline 3.1.1). It cannot be pressed again while it works. */
export function RestoreButton({ onRestore, style }: { onRestore: () => void | Promise<void>; style?: StyleProp<ViewStyle> }) {
  const [busy, setBusy] = useState(false);
  const restore = () => {
    setBusy(true);
    void Promise.resolve(onRestore()).finally(() => setBusy(false));
  };
  return <Button secondary title={busy ? '復元しています…' : '購入を復元する'} icon="refresh-outline" disabled={busy} onPress={restore} style={style} />;
}
