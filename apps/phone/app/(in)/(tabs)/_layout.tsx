import { NativeTabs } from 'expo-router/native-tabs';
import { useRosterActivity } from 'kinu';
import { usePalette } from '~/look/theme';

/** The app's places, at the thumb. A chat stands above them, so nothing of this shows in one. */
export default function Tabs() {
  const palette = usePalette();
  const { decisions } = useRosterActivity();

  return (
    <NativeTabs shadowColor="transparent" minimizeBehavior="onScrollDown" iconColor={{ default: palette.text3, selected: palette.accent }} labelStyle={{ default: { color: palette.text3 }, selected: { color: palette.accentFg } }} badgeBackgroundColor={palette.accentFill}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" /><NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        {decisions > 0 && <NativeTabs.Trigger.Badge>{String(decisions)}</NativeTabs.Trigger.Badge>}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library"><NativeTabs.Trigger.Icon sf="folder.fill" md="folder" /><NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="mail"><NativeTabs.Trigger.Icon sf="envelope.fill" md="mail" /><NativeTabs.Trigger.Label>Mail</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="you"><NativeTabs.Trigger.Icon sf="person.crop.circle.fill" md="account_circle" /><NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    </NativeTabs>
  );
}
