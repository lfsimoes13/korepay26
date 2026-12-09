/** Hosted completion collects occupation/income directly from the applicant.
 * Do not invent financial declarations or submit the full API application schema.
 */
export function buildRainHostedApplication(input: { firstName: string; lastName: string; email: string; walletAddress?: string }) {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const email = input.email.trim().toLowerCase();
  if (!firstName || !lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe nome completo e e-mail pessoal válido.');
  return { path: '/issuing/applications/user/initiate', payload: {
    firstName, lastName, email,
    ...(input.walletAddress?.trim() ? { walletAddress: input.walletAddress.trim() } : {}),
  } };
}

/** Only expose known, translated errors; upstream text may contain personal data. */
export function rainOnboardingError(status: number, responseText: string): string {
  if (/exceeded limit on approved users/i.test(responseText)) return 'O programa de cartões atingiu o limite de cadastros no ambiente da emissora. Entre em contato com o suporte KorePay.';
  if (/body\/occupation/i.test(responseText)) return 'A emissora não aceitou o formato da ocupação profissional. Entre em contato com o suporte KorePay para corrigir o cadastro.';
  if (/body\/(?:address|birthDate|nationalId|phoneNumber|phoneCountryCode|email|firstName|lastName)\b/i.test(responseText)) return 'A emissora identificou um dado cadastral inválido. Revise nome, documento, nascimento, telefone, e-mail e endereço e tente novamente.';
  if (status === 409) return 'Já existe um cadastro com esses dados na emissora. Entre em contato com o suporte KorePay para recuperar a verificação existente.';
  if (status === 429 || status >= 500) return 'A emissora está temporariamente indisponível. Aguarde alguns instantes e tente novamente.';
  return 'Não foi possível iniciar o cadastro na emissora. Tente novamente; se persistir, informe a referência abaixo ao suporte KorePay.';
}
