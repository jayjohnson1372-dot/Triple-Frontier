import { Component } from 'react';
import { CardBack } from '../components/Card.jsx';
import { BattleCard } from './BattleCard.jsx';
import { CARDS } from './engine/catalog.js';
import {
  flyCard, flipUp, faceDown, revealPulse, takePlayerSource, enemyHandRect,
  leaveBoard, powerPop, rememberBoardRect, takeBoardSource, reducedMotion,
} from '../fx.js';

const contains = (row, id) => row.some(unit => unit.u === id);
const orderKey = (order, index) => `q${order.u ?? index}`;

// A room update replaces every object. Compare the stable unit numbers instead,
// keeping the DOM nodes (and animations in flight) through unrelated snapshots.
export default class BattleSlots extends Component {
  nodes = new Map();
  pending = new Map();

  bind(key) {
    return node => {
      if (node) this.nodes.set(key, node);
      else this.nodes.delete(key);
    };
  }

  // React runs this before changing any of the six rows. A moving unit's old
  // rect is therefore available even when its destination is earlier in the DOM.
  // Unmounting the board entirely never runs this hook.
  getSnapshotBeforeUpdate(previous) {
    const { units, frame, active } = this.props;
    if (previous.frame.campaign?.battle !== frame.campaign?.battle) return null;
    for (const { u } of previous.units) {
      if (contains(units, u)) continue;
      this.pending.delete(u);
      const node = this.nodes.get(u);
      if (!node) continue;
      if (frame.board.some(side => side.some(row => contains(row, u)))) {
        rememberBoardRect(u, node.getBoundingClientRect());
      } else {
        const kind = frame.discard.some(row => contains(row, u)) ? 'destroyed'
          : contains(frame.hand, u) ? 'hand' : 'removed';
        leaveBoard(node, kind, active);
      }
    }
    return null;
  }

  componentDidUpdate(previous) {
    const { units, orders, enemy, active, frame } = this.props;
    if (previous.frame.campaign?.battle !== frame.campaign?.battle) {
      this.pending.clear();
      return;
    }
    orders.forEach((order, index) => {
      const key = orderKey(order, index);
      if (previous.orders.some((old, i) => orderKey(old, i) === key && old.id === order.id)) return;
      const node = this.nodes.get(key);
      if (enemy) flyCard(node, enemyHandRect(), { delay: index * 150 });
      else flyCard(node, takePlayerSource(order.u));
    });

    // Spy Plane orders are already face up. Match each visible order only once
    // since identical copies may arrive in the same front.
    const seen = previous.orders.map(order => order.id);
    let stagger = 0;
    for (const { u, id, power } of units) {
      const node = this.nodes.get(u);
      const old = previous.units.find(unit => unit.u === u);
      if (old) {
        if (power !== old.power) powerPop(node.querySelector('strong'), power > old.power);
        continue;
      }
      const from = takeBoardSource(u) || (!enemy && takePlayerSource(u));
      const known = seen.indexOf(id);
      if (from) {
        flyCard(node, from);
      } else if (enemy && known < 0 && !reducedMotion()) {
        faceDown(node);
        node.inert = true;
        const landing = flyCard(node, enemyHandRect(), { delay: stagger++ * 150, prepare: faceDown });
        this.pending.set(u, { node, landing });
      } else {
        if (known >= 0) seen.splice(known, 1);
        revealPulse(node, stagger++ * 120);
      }
    }

    // The room may deliver several reveals together. Follow the same caption
    // order as the board, or release all remaining backs when a player skips.
    for (const [u, { node, landing }] of this.pending) {
      if (active != null && u !== active && frame.events.some(e => e.kind === 'reveal' && e.unit === u)) continue;
      this.pending.delete(u);
      landing.then(() => {
        if (this.nodes.get(u) !== node || !node.isConnected) return;
        node.inert = false;
        flipUp(node);
      });
    }
  }

  inspectProps(id, power) {
    const open = () => this.props.inspect(id, power);
    return {
      role: 'button', tabIndex: 0, onClick: open,
      onKeyDown: event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      },
    };
  }

  render() {
    const { units, orders, active } = this.props;
    const items = units.map(({ u, id, power }) => (
      <div key={u} ref={this.bind(u)} data-u={u}
        className={`slot flip-slot${active === u ? ' resolving' : ''}`}
        {...this.inspectProps(id, power)}>
        <div className="flip-inner">
          <div className="flip-face flip-front">
            <BattleCard id={id} currentPower={power} />
            <strong>{power}</strong>
          </div>
          <div className="flip-face flip-back" aria-hidden="true"><CardBack /></div>
        </div>
      </div>
    ));
    // Only the public projection may supply orders. Never infer an opponent's
    // deployments from their hand count, seed, or the room's order log.
    orders.forEach((order, index) => {
      const key = orderKey(order, index);
      if (!Object.hasOwn(CARDS, order.id)) {
        items.push(<div key={key} ref={this.bind(key)} className="slot back"><CardBack /></div>);
        return;
      }
      const power = order.power ?? CARDS[order.id].p;
      items.push(
        <div key={key} ref={this.bind(key)} className="slot" {...this.inspectProps(order.id, power)}>
          <BattleCard id={order.id} currentPower={power} />
          <strong>•</strong>
        </div>,
      );
    });
    for (let i = items.length; i < 5; i++) items.push(<div key={`e${i}`} className="slot empty" />);
    return items;
  }
}
