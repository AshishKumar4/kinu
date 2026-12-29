import { useLocalSearchParams } from 'expo-router';
import { Page } from '~/look/Page';
import { DriveFolder } from '~/parts/DriveFolder';

export default function InDrive() {
  const { path } = useLocalSearchParams<{ path: string[] }>();

  return <Page title={path.at(-1) ?? 'Drive'} about={`/${path.join('/')}`}><DriveFolder path={`/${path.join('/')}`} /></Page>;
}
