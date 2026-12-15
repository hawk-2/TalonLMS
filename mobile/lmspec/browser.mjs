import { createGrpcWebTransport } from '@connectrpc/connect-web';
import { fromBinary, toBinary } from '@bufbuild/protobuf';
import { readAdapter, authorization } from './direct.mjs';

export async function readBrowser(source, endpoint, token = '') {
  const url = new URL(endpoint);
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
  )
    throw new Error('HTTPS required');
  const transport = createGrpcWebTransport({
    baseUrl: url.href.replace(/\/$/, ''),
    useBinaryFormat: true,
  });
  const unary = async (_path, bytes, rpc) => {
    const result = await transport.unary(
      rpc,
      undefined,
      15000,
      token ? { authorization: authorization(source.id, token, source.instance) } : {},
      fromBinary(rpc.input, bytes),
    );
    return toBinary(rpc.output, result.message);
  };
  return readAdapter(unary, source, Intl.DateTimeFormat().resolvedOptions().timeZone);
}
