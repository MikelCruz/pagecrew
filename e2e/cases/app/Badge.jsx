import { Component } from "react";

export default class Badge extends Component {
  static defaultProps = { tone: "calm" };

  render() {
    return <span className={`badge badge-${this.props.tone}`}>{this.props.tone}</span>;
  }
}
