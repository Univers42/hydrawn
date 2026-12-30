import type { Page, WebSocketRoute } from "@playwright/test";
import { Relay, type Outbound } from "../../packages/relay/src/relay.ts";

/**
 * One relay for any number of pages: the Worker's own state machine
 * (`packages/relay/src/relay.ts`), so the board, the phone, a stranger and a collaborator
 * meet as they do on the public site. Only the wires are the spec's, and they can be cut and
 * held, as a phone's are when it goes through a tunnel.
 *
 * Not `relay()` of `e2e/board.ts`: that one knows no topics.
 */
export interface Published {
  from: string;
  topic: string;
  /** The frame as it was sent. */
  text: string;
}

interface Wire {
  sockets: Map<string, WebSocketRoute>;
  opened: number;
  down: boolean;
  held: { id: string; text: string }[] | null;
}

export class RemoteRelay {
  private readonly relay = new Relay();
  private readonly wires = new Map<string, Wire>();
  readonly published: Published[] = [];

  /** `page`'s sockets, from its next one on, are on this relay, under `name`. */
  async join(page: Page, name: string): Promise<void> {
    const wire: Wire = { sockets: new Map(), opened: 0, down: false, held: null };
    this.wires.set(name, wire);
    await page.routeWebSocket(/\/ws$/, (socket) => {
      if (wire.down) {
        void socket.close();
        return;
      }
      const { id } = this.relay.open();
      wire.opened += 1;
      wire.sockets.set(id, socket);
      socket.onMessage((message) => {
        if (typeof message !== "string") return;
        if (wire.held) wire.held.push({ id, text: message });
        else this.receive(name, id, message);
      });
      socket.onClose(() => this.gone(wire, id));
    });
  }

  /** How many sockets `name` has opened, and has open. */
  sockets(name: string): { opened: number; open: number } {
    const wire = this.wire(name);
    return { opened: wire.opened, open: wire.sockets.size };
  }

  /** The network of `name` goes: every socket closed, and none opened until `mend`. */
  cut(name: string): void {
    const wire = this.wire(name);
    wire.down = true;
    for (const [id, socket] of [...wire.sockets]) {
      void socket.close();
      this.gone(wire, id);
    }
  }

  mend(name: string): void {
    this.wire(name).down = false;
  }

  /** What `name` sends is kept back until `release`, its sockets none the wiser. */
  hold(name: string): void {
    this.wire(name).held = [];
  }

  release(name: string): void {
    const wire = this.wire(name);
    const held = wire.held ?? [];
    wire.held = null;
    for (const { id, text } of held) this.receive(name, id, text);
  }

  private wire(name: string): Wire {
    const wire = this.wires.get(name);
    if (!wire) throw new Error(`nobody called ${name} is on the relay`);
    return wire;
  }

  private receive(name: string, id: string, text: string): void {
    const frame = JSON.parse(text) as { type: string; topic?: string };
    if (frame.type === "PUBLISH") {
      this.published.push({ from: name, topic: frame.topic ?? "", text });
    }
    this.deliver(this.relay.receive(id, text));
  }

  private gone(wire: Wire, id: string): void {
    if (wire.sockets.delete(id)) this.deliver(this.relay.close(id));
  }

  private deliver(out: Outbound[]): void {
    for (const { to, frame } of out) {
      for (const wire of this.wires.values()) wire.sockets.get(to)?.send(frame);
    }
  }
}
