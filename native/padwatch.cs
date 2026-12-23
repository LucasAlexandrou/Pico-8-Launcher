// padwatch: tells the launcher when both shoulder buttons are held while PICO-8 is in front.
//
// Chromium reads Xbox controllers through Windows.Gaming.Input, which is meant for the program
// in front. XInput has no such limit, so this small program reads that instead. It only reads:
// PICO-8 still gets every button.
//
//   padwatch.exe <hold ms> [button mask in hex, 300 is LB + RB]
//
// Prints "pad" when it first sees a controller and "held" once per hold.
// Ends when the launcher closes its standard input, so it cannot be left behind.
using System;
using System.Runtime.InteropServices;
using System.Threading;

static class PadWatch {
  [StructLayout(LayoutKind.Sequential)]
  struct State {
    public uint Packet;
    public ushort Buttons;
    public byte LeftTrigger, RightTrigger;
    public short LeftX, LeftY, RightX, RightY;
  }

  [DllImport("xinput1_4.dll")]
  static extern int XInputGetState(int index, out State state);

  static void Say(string word) {
    Console.Out.WriteLine(word);
    Console.Out.Flush();
  }

  static void Main(string[] args) {
    int hold = int.Parse(args[0]);
    int mask = args.Length > 1 ? Convert.ToInt32(args[1], 16) : 0x300;
    var parent = new Thread(() => { while (Console.In.Read() >= 0) { } Environment.Exit(0); });
    parent.IsBackground = true;
    parent.Start();

    var connected = new bool[4];
    var since = new long[] { -1, -1, -1, -1 };
    var clock = System.Diagnostics.Stopwatch.StartNew();
    bool seen = false;
    long nextSearch = 0;
    while (true) {
      long now = clock.ElapsedMilliseconds;
      // Asking about an empty slot is slow, so those are only checked now and then.
      bool search = now >= nextSearch;
      if (search) nextSearch = now + 2000;
      for (int i = 0; i < 4; i++) {
        if (!connected[i] && !search) continue;
        State state;
        connected[i] = XInputGetState(i, out state) == 0;
        if (connected[i] && !seen) { seen = true; Say("pad"); }
        if (!connected[i] || (state.Buttons & mask) != mask) { since[i] = -1; continue; }
        if (since[i] == -2) continue; // already reported this hold
        if (since[i] < 0) since[i] = now;
        if (now - since[i] >= hold) { since[i] = -2; Say("held"); }
      }
      Thread.Sleep(30);
    }
  }
}
