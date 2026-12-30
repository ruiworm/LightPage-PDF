/** Browser and Linux builds persist a non-extractable Web Crypto key. */
export async function systemKey(): Promise<CryptoKey | undefined> {
  return undefined;
}
