import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { getRandomValues } from 'expo-crypto';
import aes from 'aes-js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const { hex, utf8 } = aes.utils;
let queue = Promise.resolve();

function serialized(operation) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

function keys(master) {
  const seed = hex.toBytes(master);
  return {
    encryption: hmac(sha256, seed, utf8.toBytes('hbplus:session:encryption')),
    authentication: hmac(sha256, seed, utf8.toBytes('hbplus:session:authentication')),
  };
}

function storageKeys(name) {
  return { key: `hbplus.key.${hex.fromBytes(utf8.toBytes(name))}`, data: `hbplus.data.${name}` };
}

export const largeSecureStore = {
  getItem(name) {
    return serialized(async () => {
      const { key, data } = storageKeys(name);
      const [master, value] = await Promise.all([
        SecureStore.getItemAsync(key, options), AsyncStorage.getItem(data),
      ]);
      if (!master || !value) return null;
      const [iv, ciphertext, mac, extra] = value.split('.');
      if (!/^[a-f0-9]{32}$/.test(iv) || !/^(?:[a-f0-9]{2})*$/.test(ciphertext) ||
          !/^[a-f0-9]{64}$/.test(mac) || extra !== undefined) return null;
      const { encryption, authentication } = keys(master);
      const expected = hmac(sha256, authentication, utf8.toBytes(`${iv}.${ciphertext}`));
      const actual = hex.toBytes(mac);
      let difference = 0;
      for (let byte = 0; byte < expected.length; byte += 1) difference |= expected[byte] ^ actual[byte];
      if (difference) return null;
      const ctr = new aes.ModeOfOperation.ctr(encryption, new aes.Counter(hex.toBytes(iv)));
      return JSON.parse(utf8.fromBytes(ctr.decrypt(hex.toBytes(ciphertext))));
    });
  },
  setItem(name, value) {
    return serialized(async () => {
      const { key, data } = storageKeys(name);
      let master = await SecureStore.getItemAsync(key, options);
      if (!master) {
        // The session can exceed Keychain's item limit. Only the small master key goes there.
        master = hex.fromBytes(getRandomValues(new Uint8Array(32)));
        await SecureStore.setItemAsync(key, master, options);
      }
      const { encryption, authentication } = keys(master);
      const iv = getRandomValues(new Uint8Array(16));
      const ctr = new aes.ModeOfOperation.ctr(encryption, new aes.Counter(iv));
      // Escape non-BMP code units because aes-js's UTF-8 decoder handles up to three bytes.
      const serializedValue = JSON.stringify(value).replace(/[\uD800-\uDFFF]/g,
        unit => `\\u${unit.charCodeAt(0).toString(16)}`);
      const encrypted = `${hex.fromBytes(iv)}.${hex.fromBytes(ctr.encrypt(utf8.toBytes(serializedValue)))}`;
      const mac = hmac(sha256, authentication, utf8.toBytes(encrypted));
      await AsyncStorage.setItem(data, `${encrypted}.${hex.fromBytes(mac)}`);
    });
  },
  removeItem(name) {
    return serialized(async () => {
      const { key, data } = storageKeys(name);
      const results = await Promise.allSettled([SecureStore.deleteItemAsync(key, options), AsyncStorage.removeItem(data)]);
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
    });
  },
};
