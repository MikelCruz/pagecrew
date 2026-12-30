import { Component } from "react";

export default class extends Component {
  render() {
    return <p onClick={this.props.act}>Anonymous class</p>;
  }
}
