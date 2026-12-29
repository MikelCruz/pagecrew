import { Component } from "react";
import { hours } from "../data/studio.js";

export default class OpeningHours extends Component {
  render() {
    return (
      <dl className="hours">
        {hours.map(({ day, time }) => (
          <div key={day}>
            <dt>{day}</dt>
            <dd>{time}</dd>
          </div>
        ))}
      </dl>
    );
  }
}
