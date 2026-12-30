"""Inside a lane's own network: turns localhost on and adds a card that leads nowhere, so the browser does not say it
is offline (the portal holds page changes back without a connection). Lasts as long as this runs."""
import fcntl, os, signal, socket, struct

s = socket.socket()
UP = 0x41  # up, running

def flags(name):
    fcntl.ioctl(s, 0x8914, struct.pack("16sh", name, UP))

flags(b"lo")
tun = os.open("/dev/net/tun", os.O_RDWR)
fcntl.ioctl(tun, 0x400454CA, struct.pack("16sH", b"lane0", 0x1002))
for call, address in ((0x8916, "10.99.0.2"), (0x891C, "255.255.255.0")):
    fcntl.ioctl(s, call, struct.pack("16sHH4s8x", b"lane0", socket.AF_INET, 0, socket.inet_aton(address)))
flags(b"lane0")
print("lane network ready", flush=True)
signal.pause()
