"""Passes connections from one address to another: bridge.py <from> <to>, each a TCP port on localhost or a socket file."""
import asyncio, os, sys

src, dst = sys.argv[1:3]

async def pipe(reader, writer):
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    finally:
        writer.close()

async def serve(reader, writer):
    r, w = await (asyncio.open_connection("127.0.0.1", int(dst)) if dst.isdigit() else asyncio.open_unix_connection(dst))
    await asyncio.gather(pipe(reader, w), pipe(r, writer))

async def main():
    if src.isdigit():
        server = await asyncio.start_server(serve, "127.0.0.1", int(src))
    else:
        if os.path.exists(src):
            os.unlink(src)
        server = await asyncio.start_unix_server(serve, src)
    async with server:
        await server.serve_forever()

asyncio.run(main())
