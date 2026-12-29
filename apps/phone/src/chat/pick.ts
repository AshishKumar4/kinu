import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

interface Picked { readonly uri: string; readonly name: string; readonly type: string }

/** A picked thing as the file Kinu's uploads take: read from where the phone keeps it. */
async function asFile({ uri, name, type }: Picked): Promise<File> {
  return new File([await (await fetch(uri)).blob()], name, { type });
}

function pictures(result: ImagePicker.ImagePickerResult): Promise<File[]> {
  return Promise.all((result.assets ?? []).map((asset, at) => asFile({
    uri: asset.uri, type: asset.mimeType ?? 'image/jpeg', name: asset.fileName ?? `photo-${String(at + 1)}.${asset.mimeType === 'image/png' ? 'png' : 'jpg'}`,
  })));
}

export async function pickPhotos(): Promise<readonly File[]> {
  return pictures(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, quality: 0.9 }));
}

export async function takePhoto(): Promise<readonly File[]> {
  const allowed = await ImagePicker.requestCameraPermissionsAsync();

  return allowed.granted ? pictures(await ImagePicker.launchCameraAsync({ quality: 0.9 })) : [];
}

export async function pickFiles(): Promise<readonly File[]> {
  const { assets } = await DocumentPicker.getDocumentAsync({ multiple: true });

  return Promise.all((assets ?? []).map((asset) => asFile({ uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/octet-stream' })));
}
